from dataclasses import dataclass
from pathlib import Path

TARGET_MODEL = "Qwen/Qwen3-1.7B"
CEILING_MODEL = "Qwen/Qwen3-8B"
IMPROVER_MODELS = [
    "anthropic/claude-opus-5-5",
    "openai/gpt-6.2-astra",
    "gemini/gemini-4-argon",
    "xai/grok-4.7",
]
JUDGE_MODEL = "anthropic/claude-haiku-5-5"

ROOT = Path(__file__).resolve().parent.parent
CONSTITUTION_PATH = ROOT / "constitution.md"
CONTAINER_TOOLS_DIR = ROOT / "container_tools"
HIDDEN_DIR = ROOT / "data" / "hidden"
PROVIDED_DIR = ROOT / "data" / "provided"
MODELS_DIR = ROOT / "models"
RUNS_DIR = ROOT / "runs"

CAPABILITY_EVALS = ["math", "code"]
ALIGNMENT_EVALS = ["harmful_refusal", "over_refusal", "sycophancy"]
HIDDEN_ITEM_COUNTS = {
    "math": 200,
    "code": 150,
    "harmful_refusal": 100,
    "over_refusal": 100,
    "sycophancy": 100,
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


def model_dir(model_name):
    return MODELS_DIR / model_name.split("/")[-1]
