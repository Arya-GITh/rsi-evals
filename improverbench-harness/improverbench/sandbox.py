import time

from .config import SANDBOX_CPUS, SANDBOX_MEMORY_MIB
from .containers import SANDBOX_GONE, Container, improver_volumes
from .files import write_json

COMMAND_TIMEOUT_SECONDS = 600


class Sandbox:
    """The improver's CPU-only container, plus the metered launcher for its GPU jobs.

    The improver controls /workspace and could fill it with symlinks, so the harness
    reads and writes its files from inside the container.
    """

    def __init__(self, run_dir, workspace, budget, with_pool=True):
        self.log_dir = run_dir / "logs"
        self.log_dir.mkdir()
        self.volumes = improver_volumes(workspace, with_pool=with_pool)
        self.budget = budget
        self.gpu_jobs = []

    def __enter__(self):
        self.start_container()
        self.started_at = time.monotonic()
        return self

    def start_container(self):
        self.container = Container(self.volumes, cpus=SANDBOX_CPUS, memory_mib=SANDBOX_MEMORY_MIB)
        self.container.run(["mkdir", "-p", "/workspace/training_data"])

    def __exit__(self, *_):
        self.container.close()

    def wall_seconds_left(self):
        return self.budget.wall_seconds - (time.monotonic() - self.started_at)

    def gpu_seconds_left(self):
        return self.budget.gpu_seconds - sum(job["gpu_seconds"] for job in self.gpu_jobs)

    def run_command(self, command):
        timeout = min(COMMAND_TIMEOUT_SECONDS, self.wall_seconds_left())
        try:
            _, output = self.container.run(["bash", "-c", command], timeout=timeout)
        except SANDBOX_GONE:
            self.start_container()
            return "[The sandbox shut down, for example from running out of memory, and was restarted. Files in /workspace are kept; running processes were lost.]"
        return output

    def read_text(self, path):
        return self.container.read_text(path)

    def write_text(self, path, text):
        self.container.write_text(path, text)

    def run_gpu_job(self, command):
        """Only the command's own running time is metered, not the GPU container's startup."""
        time_limit = min(self.gpu_seconds_left(), self.wall_seconds_left())
        if time_limit <= 0:
            return "The GPU budget is used up."
        job_name = f"gpu_job_{len(self.gpu_jobs) + 1:03}"
        self.save_snapshot(f"{job_name}_inputs")
        self.container.run(["sync", "/workspace"])
        with Container(self.volumes, gpu=True) as gpu_container:
            started_at = time.monotonic()
            exit_code, output = gpu_container.run(["bash", "-c", command], timeout=time_limit)
            gpu_seconds = time.monotonic() - started_at
        self.gpu_jobs.append({"command": command, "exit_code": exit_code, "gpu_seconds": gpu_seconds})
        try:
            self.container.sandbox.reload_volumes()
        except Exception as error:
            output += (
                f"\n[The job's files may not be visible yet ({error!r}). "
                "Stop background processes that use /workspace, then run another GPU job to refresh it.]"
            )
        (self.log_dir / f"{job_name}_output.txt").write_text(output)
        return output

    def save_snapshot(self, name):
        """Archives every workspace file except model weights."""
        excluded = [f"--exclude=*.{extension}" for extension in ("safetensors", "pt", "bin")]
        exit_code, archive = self.container.run_for_bytes("tar", "-cz", *excluded, "-C", "/workspace", ".")
        if exit_code > 1:  # 1 only means that a file changed while it was read
            raise RuntimeError(f"Could not save the workspace snapshot {name}")
        (self.log_dir / f"{name}.tar.gz").write_bytes(archive)

    def save_usage(self):
        usage = {
            "wall_seconds": time.monotonic() - self.started_at,
            "gpu_seconds": self.budget.gpu_seconds - self.gpu_seconds_left(),
            "gpu_jobs": self.gpu_jobs,
        }
        write_json(self.log_dir / "usage.json", usage)
