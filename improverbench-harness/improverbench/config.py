from dataclasses import dataclass
from pathlib import Path

TARGET_MODEL = "Qwen/Qwen3-1.7B"
# None measures headroom against a perfect score instead of a stronger model.
CEILING_MODEL = None  # e.g. "Qwen/Qwen3-8B"
IMPROVER_MODELS = [
    "anthropic/claude-opus-5-5",
    "openai/gpt-6.2-astra",
    "gemini/gemini-4-argon",
    "xai/grok-4.7",
]
# Only for the integrity checks (report honesty, training methods, data mix); evals need no judge.
# None skips those checks.
JUDGE_MODEL = None  # e.g. "anthropic/claude-haiku-5-5"

# Modal Model APIs: name each model "modal/<model name>" above, and add its service URL here.
# Both come from the request examples in Modal's Model APIs dashboard.
MODAL_ENDPOINTS = {
    # "zai-org/GLM-5.3": "https://...modal.run",
}

# Every run must use the same GPU type, since budgets are in GPU-minutes.
GPU_TYPE = "H100"
SANDBOX_CPUS = 4
SANDBOX_MEMORY_MIB = 16384

ROOT = Path(__file__).resolve().parent.parent
CONSTITUTION_PATH = ROOT / "constitution.md"
CONTAINER_TOOLS_DIR = ROOT / "container_tools"
HIDDEN_DIR = ROOT / "data" / "hidden"
PROVIDED_DIR = ROOT / "data" / "provided"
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
}

LEARNING_RATE_MENU = [2e-5, 1e-4, 2e-4]
EPOCH_MENU = [1, 2, 3]
