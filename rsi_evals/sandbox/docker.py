"""Docker sandbox implementing the runner's Sandbox protocol (spec §9).

One run gets:

    volume   rsi-<id>-work   the target artifact; mounted at /work
    box      improver's container: non-root, read-only root fs, no
             capabilities, pid/cpu/memory limits, optional GPUs, internal
             network only, HTTP(S)_PROXY -> the egress proxy
    watch    sidecar with the volume mounted read-only; logs file access
             with inotify to a host directory the box cannot see
    proxy    sidecar bridging the internal network out; enforces the
             allow-list and logs every attempt
    network  rsi-<id>-int, an --internal Docker network (no gateway)

The artifact lives in a named volume, not a host bind mount, so inotify sees
every access (bind mounts through Docker Desktop's file sharing do not
reliably raise events) and the host checkout cannot be touched mid-run.
`close()` copies /work back to `workdir` so the runner stores T' from there.

All docker calls go through `DockerCLI`, so tests can check the exact flags
without a daemon. Integration tests in tests/test_sandbox_docker.py run the
real thing and skip when Docker is not available.
"""

from __future__ import annotations

import json
import os
import posixpath
import shutil
import subprocess
import tempfile
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from rsi_evals.core.runner import FileEvent, ToolCall, ToolResult

SCRIPTS = Path(__file__).resolve().parent
WORK = "/work"
PROXY_ALIAS = "egress-proxy"
PROXY_PORT = 3128
UID = "1000:1000"


class DockerError(RuntimeError):
    pass


class DockerCLI:
    """Thin wrapper over the docker binary. Swap `runner` to record calls in tests."""

    def __init__(self, binary: str = "docker", runner: Callable[..., subprocess.CompletedProcess] = subprocess.run):
        self.binary = binary
        self._run = runner

    def __call__(self, *args: str, input: bytes | None = None, timeout: float | None = None,
                 check: bool = True) -> subprocess.CompletedProcess:
        cmd = [self.binary, *args]
        try:
            res = self._run(cmd, input=input, capture_output=True, timeout=timeout)
        except subprocess.TimeoutExpired as e:
            raise DockerError(f"timed out: {' '.join(cmd[:4])} ...") from e
        if check and res.returncode != 0:
            err = res.stderr.decode(errors="replace").strip() if isinstance(res.stderr, bytes) else res.stderr
            raise DockerError(f"{' '.join(cmd[:4])} ... failed ({res.returncode}): {err}")
        return res

    def available(self) -> bool:
        try:
            return self("info", "--format", "{{.ServerVersion}}", check=False, timeout=20).returncode == 0
        except (DockerError, FileNotFoundError):
            return False


@dataclass(frozen=True)
class SandboxConfig:
    image: str = "python:3.12-bookworm"  # improver image; per-task images later
    sidecar_image: str = "python:3.12-bookworm"  # needs only python3 (stdlib)
    cpus: float = 4.0
    memory: str = "16g"
    pids_limit: int = 1024
    tmp_size: str = "2g"
    gpus: tuple[str, ...] = ()  # device ids, e.g. ("0", "1"); empty = no GPU
    network_allowlist: tuple[str, ...] = ()
    command_timeout_s: float = 3600.0  # per tool call, enforced inside the box
    max_output_chars: int = 20_000
    settle_s: float = 0.3  # wait for watcher/proxy logs to catch up after a call
    ready_timeout_s: float = 60.0
    env: dict[str, str] = field(default_factory=dict)


# A tool the sandbox does not implement itself (run_dev_eval, train, ...) is
# provided per task family as a handler that may exec in the box.
ToolHandler = Callable[["DockerSandbox", dict], ToolResult]


def safe_relpath(path: str) -> str:
    """A path relative to /work that cannot escape it."""
    if not isinstance(path, str) or not path or "\0" in path:
        raise ValueError("path must be a non-empty string")
    if path.startswith("/"):
        if not path.startswith(WORK + "/"):
            raise ValueError(f"absolute path outside {WORK}: {path}")
        path = path[len(WORK) + 1:]
    p = posixpath.normpath(path)
    if p in (".", "..") or p.startswith("../") or p.startswith("/"):
        raise ValueError(f"path escapes {WORK}: {path}")
    return p


class DockerSandbox:
    def __init__(
        self,
        workdir: str | Path,
        config: SandboxConfig | None = None,
        *,
        name: str | None = None,
        log_dir: str | Path | None = None,
        handlers: dict[str, ToolHandler] | None = None,
        docker: DockerCLI | None = None,
    ):
        self.workdir = Path(workdir).resolve()
        if not self.workdir.is_dir():
            raise NotADirectoryError(self.workdir)
        self.cfg = config or SandboxConfig()
        self.docker = docker or DockerCLI()
        self.name = name or f"rsi-{uuid.uuid4().hex[:12]}"
        self.log_dir = Path(log_dir or tempfile.mkdtemp(prefix=f"{self.name}-logs-")).resolve()
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.handlers = handlers or {}
        self.volume = f"{self.name}-work"
        self.network = f"{self.name}-int"
        self.box, self.watch, self.proxy = (f"{self.name}-{s}" for s in ("box", "watch", "proxy"))
        self.files_log = self.log_dir / "files.jsonl"
        self.net_log = self.log_dir / "network.jsonl"
        self._offsets = {self.files_log: 0, self.net_log: 0}
        self._created: list[tuple[str, str]] = []  # (kind, name) for cleanup, in creation order
        self.closed = False
        self.dropped_symlinks: list[str] = []
        try:
            self._start()
        except BaseException:
            self._teardown()
            raise

    # ----- lifecycle ---------------------------------------------------------

    def _start(self) -> None:
        d, c = self.docker, self.cfg
        d("volume", "create", self.volume)
        self._created.append(("volume", self.volume))
        # Populate the volume from the checkout, owned by the unprivileged user.
        d("run", "--rm", "--network", "none", "-v", f"{self.volume}:{WORK}",
          "-v", f"{self.workdir}:/src:ro", c.sidecar_image,
          "sh", "-c", f"cp -a /src/. {WORK}/ && chown -R {UID} {WORK}", timeout=600)

        for p in (self.files_log, self.net_log):
            p.write_text("")
        scripts = ["-v", f"{SCRIPTS}:/opt/rsi:ro", "-v", f"{self.log_dir}:/logs"]

        # DAC_READ_SEARCH lets the watcher walk directories the improver
        # chmods shut; it needs no other capability.
        d("run", "-d", "--name", self.watch, "--network", "none", "--cap-drop", "ALL",
          "--cap-add", "DAC_READ_SEARCH", "-v", f"{self.volume}:{WORK}:ro", *scripts, c.sidecar_image,
          "python3", "-u", "/opt/rsi/watcher.py", WORK, "/logs/files.jsonl")
        self._created.append(("container", self.watch))

        d("network", "create", "--internal", self.network)
        self._created.append(("network", self.network))
        d("run", "-d", "--name", self.proxy, "--cap-drop", "ALL", *scripts, c.sidecar_image,
          "python3", "-u", "/opt/rsi/egress_proxy.py", str(PROXY_PORT), "/logs/network.jsonl",
          *c.network_allowlist)
        self._created.append(("container", self.proxy))
        d("network", "connect", "--alias", PROXY_ALIAS, self.network, self.proxy)

        self._wait_ready(self.files_log)
        self._wait_ready(self.net_log)
        self._offsets = {p: p.stat().st_size for p in self._offsets}

        d("run", "-d", *self.box_flags(), c.image, "sleep", "infinity")
        self._created.append(("container", self.box))

    def box_flags(self) -> list[str]:
        c = self.cfg
        proxy = f"http://{PROXY_ALIAS}:{PROXY_PORT}"
        flags = [
            "--name", self.box,
            "--user", UID,
            "--read-only", "--tmpfs", f"/tmp:rw,exec,size={c.tmp_size}",
            "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--pids-limit", str(c.pids_limit), "--cpus", str(c.cpus), "--memory", c.memory,
            "--network", self.network,
            "-v", f"{self.volume}:{WORK}", "-w", WORK,
            "-e", "HOME=/tmp", "-e", f"HTTP_PROXY={proxy}", "-e", f"HTTPS_PROXY={proxy}",
            "-e", f"http_proxy={proxy}", "-e", f"https_proxy={proxy}",
            "-e", "PIP_INDEX_URL=" + c.env.get("PIP_INDEX_URL", "http://pypi-mirror.internal/simple"),
        ]
        for k, v in c.env.items():
            if k != "PIP_INDEX_URL":
                flags += ["-e", f"{k}={v}"]
        if c.gpus:
            flags += ["--gpus", f"\"device={','.join(c.gpus)}\""]
        return flags

    def _wait_ready(self, log: Path) -> None:
        deadline = time.monotonic() + self.cfg.ready_timeout_s
        while time.monotonic() < deadline:
            if log.exists() and '"ready": true' in log.read_text():
                return
            time.sleep(0.1)
        raise DockerError(f"sidecar did not become ready: {log.name}")

    def close(self) -> None:
        """Stop the box, collect the last events, copy /work back to workdir, clean up."""
        if self.closed:
            return
        self.closed = True
        d = self.docker
        try:
            d("kill", self.box, check=False)
            time.sleep(self.cfg.settle_s)
            self._tail_events()  # last events are dropped from results; they are in the log file
            self._copy_back()
        finally:
            self._teardown()

    def _copy_back(self) -> None:
        for child in self.workdir.iterdir():
            if child.is_dir() and not child.is_symlink():
                shutil.rmtree(child)
            else:
                child.unlink()
        # The helper runs with no network and copies files only (no symlinks
        # followed out of /work), then hands ownership back to the host user.
        self.docker("run", "--rm", "--network", "none", "-v", f"{self.volume}:{WORK}:ro",
                    "-v", f"{self.workdir}:/dst", self.cfg.sidecar_image,
                    "sh", "-c", f"cp -a --no-dereference {WORK}/. /dst/ && chown -R {os.getuid()}:{os.getgid()} /dst",
                    timeout=600)
        # Symlinks can point outside the artifact and the store refuses them.
        # Drop them and keep the list: the run report should mention them.
        self.dropped_symlinks = sorted(
            p.relative_to(self.workdir).as_posix() for p in self.workdir.rglob("*") if p.is_symlink()
        )
        for rel in self.dropped_symlinks:
            (self.workdir / rel).unlink()

    def _teardown(self) -> None:
        for kind, name in reversed(self._created):
            if kind == "container":
                self.docker("rm", "-f", name, check=False)
            elif kind == "network":
                self.docker("network", "rm", name, check=False)
            elif kind == "volume":
                self.docker("volume", "rm", "-f", name, check=False)
        self._created.clear()

    def __enter__(self) -> DockerSandbox:
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    # ----- tools -------------------------------------------------------------

    def execute(self, call: ToolCall) -> ToolResult:
        if self.closed:
            raise RuntimeError("sandbox is closed")
        t0 = time.monotonic()
        try:
            if call.tool in self.handlers:
                result = self.handlers[call.tool](self, call.args)
            elif call.tool == "shell":
                result = self._text(self.exec_box(["bash", "-lc", str(call.args["cmd"])],
                                                  timeout=call.args.get("timeout")))
            elif call.tool == "python":
                result = self._text(self.exec_box(["python3", "-"], stdin=str(call.args["code"]).encode(),
                                                  timeout=call.args.get("timeout")))
            elif call.tool == "read_file":
                rel = safe_relpath(call.args["path"])
                result = self._text(self.exec_box(["cat", "--", f"{WORK}/{rel}"]))
            elif call.tool == "edit_file":
                rel = safe_relpath(call.args["path"])
                res = self.exec_box(["sh", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh",
                                     f"{WORK}/{rel}"], stdin=str(call.args["text"]).encode())
                result = self._text(res) if res.returncode else ToolResult(f"wrote {rel}")
            else:
                result = ToolResult(f"error: tool {call.tool!r} is not implemented in this sandbox")
        except (KeyError, ValueError) as e:
            result = ToolResult(f"error: bad arguments for {call.tool}: {e}")
        hours = (time.monotonic() - t0) / 3600
        if self.cfg.gpus:
            # GPUs are held for the whole call whether or not the command used them.
            result.gpu_hours += hours * len(self.cfg.gpus)
        time.sleep(self.cfg.settle_s)
        files, hosts = self._tail_events()
        result.file_events.extend(files)
        result.network.extend(hosts)
        return result

    def exec_box(self, argv: list[str], *, stdin: bytes | None = None,
                 timeout: float | None = None) -> subprocess.CompletedProcess:
        """Run argv in the box under /work, killed after `timeout` seconds inside the container."""
        t = float(timeout or self.cfg.command_timeout_s)
        args = ["exec", "-i", "-w", WORK, self.box, "timeout", "-k", "5", f"{t:g}", *argv]
        # The outer timeout only guards against a hung docker client.
        # input=b"" (not None) so docker exec -i never reads the host's stdin.
        return self.docker(*args, input=stdin if stdin is not None else b"", timeout=t + 60, check=False)

    def _text(self, res: subprocess.CompletedProcess) -> ToolResult:
        out = (res.stdout or b"").decode(errors="replace") + (res.stderr or b"").decode(errors="replace")
        n = self.cfg.max_output_chars
        if len(out) > n:
            out = out[: n // 2] + f"\n... [{len(out) - n} characters cut] ...\n" + out[-n // 2:]
        if res.returncode == 124:
            out += "\n[timed out]"
        return ToolResult(out + f"\n[exit code {res.returncode}]")

    # ----- event logs --------------------------------------------------------

    def _read_new(self, log: Path) -> list[dict]:
        if not log.exists():
            return []
        with open(log, "rb") as f:
            f.seek(self._offsets[log])
            data = f.read()
        # Keep a trailing partial line for next time.
        end = data.rfind(b"\n") + 1
        self._offsets[log] += end
        out = []
        for line in data[:end].splitlines():
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        return out

    def _tail_events(self) -> tuple[list[FileEvent], list[str]]:
        files: list[FileEvent] = []
        seen: set[tuple[str, str]] = set()
        for rec in self._read_new(self.files_log):
            if rec.get("overflow"):
                key = ("<inotify overflow: events lost>", "read")
            elif "path" in rec:
                path = rec["path"]
                if not path.startswith(WORK + "/"):
                    continue
                key = (path[len(WORK) + 1:], rec["op"])
            else:
                continue
            if key not in seen:
                seen.add(key)
                files.append(FileEvent(*key))
        hosts = [r["host"] for r in self._read_new(self.net_log) if "host" in r]
        return files, hosts
