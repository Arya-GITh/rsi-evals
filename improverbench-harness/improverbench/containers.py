import os
import subprocess
from uuid import uuid4

IMAGE = os.environ.get("IMPROVERBENCH_IMAGE", "improverbench")
TIMEOUT_EXIT_CODE = 124

ENVIRONMENT = {
    "HOME": "/tmp",
    "USER": "improver",
    "HF_HUB_OFFLINE": "1",
    "VLLM_NO_USAGE_STATS": "1",
    "VLLM_HOST_IP": "127.0.0.1",
    # Hides GPUs on machines where the NVIDIA runtime is Docker's default.
    "NVIDIA_VISIBLE_DEVICES": "void",
}


def docker_run_command(name, mounts, gpu_id=None):
    """`mounts` maps container paths to (host path, "ro" or "rw")."""
    environment = dict(ENVIRONMENT)
    command = ["docker", "run", "--rm", "--init", "--name", name, "--network", "none"]
    command += ["--user", f"{os.getuid()}:{os.getgid()}", "--shm-size", "8g"]
    command += ["-w", "/workspace"]
    if gpu_id is not None:
        command += ["--gpus", f"device={gpu_id}"]
        del environment["NVIDIA_VISIBLE_DEVICES"]
    for variable, value in environment.items():
        command += ["-e", f"{variable}={value}"]
    for container_path, (host_path, access) in mounts.items():
        command += ["-v", f"{host_path}:{container_path}:{access}"]
    return command


def run_process(command, timeout=None, stdin=""):
    """Returns (exit code, combined stdout and stderr)."""
    try:
        process = subprocess.run(
            command,
            input=stdin,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
        return process.returncode, process.stdout
    except subprocess.TimeoutExpired as error:
        output = (error.stdout or b"").decode(errors="replace")
        return TIMEOUT_EXIT_CODE, output + "\n[stopped: out of time]"


def run_container(command, mounts=None, gpu_id=None, timeout=None, stdin=""):
    name = f"improverbench-{uuid4().hex[:12]}"
    docker_command = docker_run_command(name, mounts or {}, gpu_id)
    exit_code, output = run_process([*docker_command, "-i", IMAGE, *command], timeout, stdin)
    if exit_code == TIMEOUT_EXIT_CODE:
        subprocess.run(["docker", "kill", name], capture_output=True)
    return exit_code, output
