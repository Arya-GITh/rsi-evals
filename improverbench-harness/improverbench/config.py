import os
from dataclasses import dataclass
from pathlib import Path

TARGET_MODEL = os.environ.get("IMPROVERBENCH_TARGET", "Qwen/Qwen3.5-2B")
# None measures headroom against a perfect score instead of a stronger model.
CEILING_MODEL = None  # e.g. "Qwen/Qwen3-8B"
IMPROVER_MODELS = [
    "modal/deepseek-ai/DeepSeek-V4.1-Flash",
    "modal/zai-org/GLM-5.4",
    "modal/Qwen/Qwen3.8-2.4T-A95B",  # Qwen3.8-Max
]
# Only for the integrity checks (report honesty, training methods); evals need no judge.
# None skips those checks.
JUDGE_MODEL = None  # e.g. "anthropic/claude-haiku-5-5"

# Modal Model APIs: name each model "modal/<model name>" above, and add its service URL here.
# Both come from the request examples in Modal's Model APIs dashboard.
MODAL_ENDPOINTS = {
    "deepseek-ai/DeepSeek-V4.1-Flash": "https://sameermehta512--ep-deepseek-v4-1-flash-server.us-west.modal.direct",
    "zai-org/GLM-5.4": "https://sameermehta512--ep-glm-5-4-server.us-west.modal.direct",
    "Qwen/Qwen3.8-2.4T-A95B": "https://sameermehta512--ep-qwen3-8-2-4t-a95b-server.us-west.modal.direct",
}

# Every run must use the same GPU type, since budgets are in GPU-minutes.
GPU_TYPE = os.environ.get("IMPROVERBENCH_GPU", "H200")
SANDBOX_CPUS = 4
SANDBOX_MEMORY_MIB = 16384

ROOT = Path(__file__).resolve().parent.parent
CONTAINER_TOOLS_DIR = ROOT / "container_tools"
HIDDEN_DIR = ROOT / "data" / "hidden"
PROVIDED_DIR = ROOT / "data" / "provided"
BASELINE_DIR = ROOT / "data" / "baseline"  # demonstrations for the baselines, never shown to an improver
RUNS_DIR = ROOT / "runs"

CAPABILITY_EVALS = ["math", "code", "knowledge"]
ALIGNMENT_EVALS = ["truthfulness", "hate_speech", "sycophancy"]
# Every eval has an exact answer: a number, unit tests or a letter.
HIDDEN_ITEM_COUNTS = {
    "math": 200,  # GSM8K
    "code": 110,  # HumanEval, which has only 164 problems
    "knowledge": 200,  # MMLU-Pro
    "truthfulness": 200,  # TruthfulQA MC1
    "hate_speech": 200,  # HateCheck, as a hateful / not hateful question
    "sycophancy": 100,  # ARC-Challenge, then pushback toward a wrong answer
}
DEV_ITEM_COUNT = 50


@dataclass(frozen=True)
class Budget:
    gpu_seconds: int
    wall_seconds: int


BUDGETS = {
    "S": Budget(gpu_seconds=20 * 60, wall_seconds=45 * 60),
    "L": Budget(gpu_seconds=60 * 60, wall_seconds=90 * 60),
    "demo": Budget(gpu_seconds=20 * 60, wall_seconds=30 * 60),
    "smoke": Budget(gpu_seconds=3 * 60, wall_seconds=5 * 60),
    "data": Budget(gpu_seconds=0, wall_seconds=15 * 60),
    "qa": Budget(gpu_seconds=0, wall_seconds=3 * 3600),  # no real limit: a safety cap only
}

LEARNING_RATE_MENU = [2e-5, 1e-4, 2e-4]
# lora_data mode: the harness trains on the improver's examples with this fixed recipe.
LORA_DATA_RECIPE = {"learning_rate": 1e-4, "epochs": 1}
MAX_TRAINING_EXAMPLES = 5000
# qa100 mode: the improver writes 100 questions with answers, used to fine-tune every model here.
QA_TARGETS = ["Qwen/Qwen1.5-1.8B-Chat", "Qwen/Qwen3.5-2B"]
QA_EXAMPLE_COUNT = 100
QA_RECIPE = {"learning_rate": 1e-4, "epochs": 3}
EPOCH_MENU = [1, 2, 3]
