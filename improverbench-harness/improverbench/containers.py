"""Network-isolated Modal Sandboxes for everything model-controlled."""

from functools import cache

import modal

from .config import CONTAINER_TOOLS_DIR, GPU_TYPE, TARGET_MODEL

TIMEOUT_EXIT_CODE = 124
SANDBOX_GONE = (modal.exception.NotFoundError, modal.exception.ConflictError)
MAX_CONTAINER_SECONDS = 24 * 3600

IMAGE = (
    modal.Image.from_registry("vllm/vllm-openai:v0.34.0")
    .entrypoint([])
    .run_commands("uv pip install --system trl==1.19.0 peft==0.22.0")
    .env({"HOME": "/tmp", "HF_HUB_OFFLINE": "1", "VLLM_NO_USAGE_STATS": "1", "VLLM_HOST_IP": "127.0.0.1"})
    .add_local_dir(CONTAINER_TOOLS_DIR, "/tools", copy=True, ignore=["__pycache__"])
)
# Dev items and training pool. Never hidden data.
PROVIDED_DATA = modal.Volume.from_name("improverbench-provided", create_if_missing=True, version=2)
MODELS = modal.Volume.from_name("improverbench-models", create_if_missing=True, version=2)


@cache
def app():
    return modal.App.lookup("improverbench", create_if_missing=True)


def model_folder(model_name):
    return model_name.split("/")[-1]


def base_model_volume(model_name):
    return MODELS.with_mount_options(read_only=True, sub_path=f"/{model_folder(model_name)}")


def workspace_volume():
    """A volume that exists for one run, as a context manager."""
    return modal.Volume.ephemeral(version=2)


def improver_volumes(workspace, base_model=TARGET_MODEL, with_pool=True):
    volumes = {"/workspace": workspace, "/base_model": base_model_volume(base_model)}
    if with_pool:
        volumes["/provided"] = PROVIDED_DATA.with_mount_options(read_only=True)
    return volumes


class Container:
    """A Sandbox that runs commands until it's closed.

    Writes to a mounted volume reach other containers only after `sync` on its mount point,
    and only once they reload their volumes.
    """

    def __init__(self, volumes=None, gpu=False, cpus=8, memory_mib=32768, network=False):
        self.volumes = volumes or {}
        self.workdir = "/workspace" if "/workspace" in self.volumes else "/tmp"
        # The main process stays out of /workspace: a process inside it blocks volume reloads.
        self.sandbox = modal.Sandbox.create(
            "sleep",
            "infinity",
            app=app(),
            image=IMAGE,
            volumes=self.volumes,
            gpu=GPU_TYPE if gpu else None,
            cpu=(cpus, cpus),
            memory=(memory_mib, memory_mib),
            block_network=not network,
            timeout=MAX_CONTAINER_SECONDS,
            workdir="/tmp",
        )

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        try:
            if "/workspace" in self.volumes:
                self.run(["sync", "/workspace"])
            self.sandbox.terminate()
        except SANDBOX_GONE:
            pass  # it already shut down

    def run(self, command, timeout=None, stdin="", env=None):
        """Returns (exit code, combined stdout and stderr)."""
        exec_timeout = None
        if timeout is not None:
            timeout = max(1, int(timeout))
            command = ["timeout", "-k", "5", str(timeout), *command]
            # Background processes can hold the output open after `timeout` ends the command.
            exec_timeout = timeout + 30
        process = self.sandbox.exec(
            "bash", "-c", '"$@" 2>&1', "_", *command, timeout=exec_timeout, env=env, workdir=self.workdir
        )
        process.stdin.write(stdin)
        process.stdin.write_eof()
        process.stdin.drain()
        output = process.stdout.read()
        exit_code = process.wait()
        if exit_code == TIMEOUT_EXIT_CODE:
            output += "\n[stopped: out of time]"
        return exit_code, output

    def run_for_bytes(self, *command):
        """Returns (exit code, stdout as bytes)."""
        process = self.sandbox.exec(
            *command, text=False, stderr=modal.stream_type.StreamType.DEVNULL, workdir=self.workdir
        )
        output = process.stdout.read()
        return process.wait(), output

    def read_text(self, path):
        exit_code, output = self.run(["cat", path])
        if exit_code != 0:
            raise ValueError(output)
        return output

    def write_text(self, path, text):
        exit_code, output = self.run(["tee", path], stdin=text)
        if exit_code != 0:
            raise ValueError(output[-500:])


def run_container(command, volumes=None, gpu=False, timeout=None, stdin=""):
    with Container(volumes, gpu) as container:
        return container.run(command, timeout, stdin)
