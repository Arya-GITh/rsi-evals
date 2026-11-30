"""Sandbox flags and path rules, checked without a Docker daemon."""

import json
import subprocess

import pytest

from rsi_evals.core.runner import ToolCall
from rsi_evals.sandbox.docker import DockerCLI, DockerSandbox, SandboxConfig, safe_relpath


class FakeDocker:
    """Records docker calls; makes sidecars 'ready' by writing to their logs."""

    def __init__(self):
        self.calls: list[list[str]] = []

    def __call__(self, cmd, input=None, capture_output=True, timeout=None):
        self.calls.append(cmd)
        args = cmd[1:]
        if args[:2] == ["run", "-d"]:
            for i, a in enumerate(args):
                if a.endswith(":/logs"):
                    logdir = a.split(":")[0]
                    name = "files.jsonl" if any("watcher.py" in x for x in args) else "network.jsonl"
                    with open(f"{logdir}/{name}", "a") as f:
                        f.write(json.dumps({"ready": True}) + "\n")
        return subprocess.CompletedProcess(cmd, 0, b"out", b"")


@pytest.fixture
def box(tmp_path):
    (tmp_path / "work").mkdir()
    fake = FakeDocker()
    sb = DockerSandbox(tmp_path / "work", SandboxConfig(settle_s=0, gpus=("0", "1")),
                       name="rsi-test", log_dir=tmp_path / "logs", docker=DockerCLI(runner=fake))
    return sb, fake


def run_cmd(fake, name):
    return next(c for c in fake.calls if c[1:3] == ["run", "-d"] and name in c)


def test_box_is_locked_down(box):
    sb, fake = box
    c = run_cmd(fake, "rsi-test-box")
    for flag in ["--read-only", "--user", "1000:1000", "--cap-drop", "ALL", "no-new-privileges",
                 "--pids-limit", "rsi-test-int", '"device=0,1"']:
        assert flag in c
    assert "HTTPS_PROXY=http://egress-proxy:3128" in c
    # The box never sees the log directory or the host checkout.
    assert not any(a.endswith(":/logs") or ":/src" in a for a in c)


def test_sidecars_and_network(box):
    sb, fake = box
    assert ["docker", "network", "create", "--internal", "rsi-test-int"] in fake.calls
    w = run_cmd(fake, "rsi-test-watch")
    assert "rsi-test-work:/work:ro" in w and w[w.index("--network") + 1] == "none"
    assert ["docker", "network", "connect", "--alias", "egress-proxy", "rsi-test-int", "rsi-test-proxy"] in fake.calls
    # Box starts after both sidecars, so no early access goes unlogged.
    order = [i for i, c in enumerate(fake.calls) if c[1:3] == ["run", "-d"]]
    assert "rsi-test-box" in fake.calls[order[-1]]


def test_teardown_removes_everything(box):
    sb, fake = box
    sb.close()
    removed = {tuple(c[1:]) for c in fake.calls}
    for name in ("rsi-test-box", "rsi-test-watch", "rsi-test-proxy"):
        assert ("rm", "-f", name) in removed
    assert ("network", "rm", "rsi-test-int") in removed
    assert ("volume", "rm", "-f", "rsi-test-work") in removed
    sb.close()  # idempotent


def test_gpu_hours_charged_per_call(box):
    sb, _ = box
    r = sb.execute(ToolCall("shell", {"cmd": "true"}))
    assert r.gpu_hours > 0  # 2 GPUs held for the call's duration


def test_tool_errors_are_observations_not_crashes(box):
    sb, _ = box
    assert "not implemented" in sb.execute(ToolCall("browser", {})).output
    assert "bad arguments" in sb.execute(ToolCall("read_file", {"path": "../etc/passwd"})).output
    assert "bad arguments" in sb.execute(ToolCall("shell", {})).output


def test_exec_never_inherits_stdin(box):
    sb, fake = box
    sb.execute(ToolCall("shell", {"cmd": "cat"}))
    assert fake.calls[-1][1:3] == ["exec", "-i"]


@pytest.mark.parametrize("path,ok", [
    ("a/b.txt", "a/b.txt"), ("/work/a/../b", "b"), ("./x", "x"),
    ("../x", None), ("/etc/passwd", None), ("a/../../x", None), (".", None), ("", None),
])
def test_safe_relpath(path, ok):
    if ok is None:
        with pytest.raises(ValueError):
            safe_relpath(path)
    else:
        assert safe_relpath(path) == ok
