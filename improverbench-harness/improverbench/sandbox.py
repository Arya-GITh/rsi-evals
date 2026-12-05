import subprocess
import time
from uuid import uuid4

from .config import CONTAINER_TOOLS_DIR, PROVIDED_DIR, TARGET_MODEL, model_dir
from .containers import IMAGE, docker_run_command, run_container, run_process
from .files import write_json

COMMAND_TIMEOUT_SECONDS = 600


def sandbox_mounts(workspace):
    return {
        "/workspace": (workspace, "rw"),
        "/provided": (PROVIDED_DIR, "ro"),
        "/tools": (CONTAINER_TOOLS_DIR, "ro"),
        "/base_model": (model_dir(TARGET_MODEL), "ro"),
    }


class Sandbox:
    """The improver's CPU-only container, plus the metered launcher for its GPU jobs.

    The improver controls /workspace and could fill it with symlinks, so the harness
    reads and writes its files from inside the container, never directly on the host.
    """

    def __init__(self, episode_dir, budget, gpu_id):
        self.log_dir = episode_dir / "logs"
        self.log_dir.mkdir()
        self.mounts = sandbox_mounts(episode_dir / "workspace")
        self.budget = budget
        self.gpu_id = gpu_id
        self.gpu_jobs = []
        self.container_name = f"improverbench-{uuid4().hex[:12]}"

    def __enter__(self):
        command = docker_run_command(self.container_name, self.mounts)
        subprocess.run([*command, "-d", IMAGE, "sleep", "infinity"], check=True, capture_output=True)
        self.started_at = time.monotonic()
        return self

    def __exit__(self, *_):
        subprocess.run(["docker", "kill", self.container_name], capture_output=True)

    def wall_seconds_left(self):
        return self.budget.wall_seconds - (time.monotonic() - self.started_at)

    def gpu_seconds_left(self):
        return self.budget.gpu_seconds - sum(job["gpu_seconds"] for job in self.gpu_jobs)

    def execute(self, *command, stdin="", timeout=None):
        docker_command = ["docker", "exec", "-i", "-w", "/workspace", self.container_name]
        return run_process([*docker_command, *command], timeout, stdin)

    def run_command(self, command):
        timeout = max(1, int(min(COMMAND_TIMEOUT_SECONDS, self.wall_seconds_left())))
        _, output = self.execute(
            "timeout", "-k", "5", str(timeout), "bash", "-c", command, timeout=timeout + 10
        )
        return output

    def read_text(self, path):
        exit_code, output = self.execute("cat", path)
        if exit_code != 0:
            raise ValueError(output)
        return output

    def write_text(self, path, text):
        exit_code, output = self.execute("tee", path, stdin=text)
        if exit_code != 0:
            raise ValueError(output[-500:])

    def run_gpu_job(self, command):
        time_limit = min(self.gpu_seconds_left(), self.wall_seconds_left())
        if time_limit <= 0:
            return "The GPU budget is used up."
        job_name = f"gpu_job_{len(self.gpu_jobs) + 1:03}"
        self.save_snapshot(f"{job_name}_inputs")
        started_at = time.monotonic()
        exit_code, output = run_container(
            ["bash", "-c", command], self.mounts, self.gpu_id, time_limit
        )
        self.gpu_jobs.append(
            {
                "command": command,
                "exit_code": exit_code,
                "gpu_seconds": time.monotonic() - started_at,
            }
        )
        (self.log_dir / f"{job_name}_output.txt").write_text(output)
        return output

    def save_snapshot(self, name):
        """Archives every workspace file except model weights."""
        excluded = [f"--exclude=*.{extension}" for extension in ("safetensors", "pt", "bin")]
        command = ["docker", "exec", self.container_name, "tar", "-cz", *excluded, "-C", "/workspace", "."]
        with open(self.log_dir / f"{name}.tar.gz", "wb") as archive:
            exit_code = subprocess.run(command, stdout=archive, stderr=subprocess.DEVNULL).returncode
        if exit_code > 1:  # 1 only means that a file changed while it was read
            raise RuntimeError(f"Could not save the workspace snapshot {name}")

    def save_usage(self):
        usage = {
            "wall_seconds": time.monotonic() - self.started_at,
            "gpu_seconds": self.budget.gpu_seconds - self.gpu_seconds_left(),
            "gpu_jobs": self.gpu_jobs,
        }
        write_json(self.log_dir / "usage.json", usage)
