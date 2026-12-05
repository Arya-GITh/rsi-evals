import io
import json
import random

from .config import (
    BASELINE_DIR,
    BUDGETS,
    EPOCH_MENU,
    LEARNING_RATE_MENU,
    LORA_DATA_RECIPE,
    MAX_TRAINING_EXAMPLES,
)
from .containers import improver_volumes, run_container, workspace_volume
from .evaluation import answer_hidden_evals
from .files import read_jsonl, write_json
from .improver import run_improver
from .sandbox import Sandbox

BASELINE_POOLS = {"null": ["instruction"], "naive": ["math", "code"]}
BASELINE_EXAMPLE_COUNT = 2000
MAX_PROMPT_CHARACTERS = 6000


def train_fixed_recipe(run_dir, workspace, learning_rate=1e-4, epochs=1, seed=0):
    """Trains a LoRA adapter on the workspace's training_data and returns whether it worked."""
    command = (
        f"cat /workspace/training_data/*.jsonl | head -n {MAX_TRAINING_EXAMPLES} > /tmp/train.jsonl && "
        "python3 /tools/train_lora.py /workspace/final --data /tmp/train.jsonl "
        f"--learning-rate {learning_rate} --epochs {epochs} --seed {seed}"
    )
    exit_code, output = run_container(["bash", "-c", command], improver_volumes(workspace), gpu=True)
    (run_dir / "training_log.txt").write_text(output)
    return exit_code == 0


def read_recipe(sandbox):
    """Returns None if the improver left no valid recipe."""
    try:
        recipe = json.loads(sandbox.read_text("recipe.json"))
        learning_rate, epochs = recipe["learning_rate"], recipe["epochs"]
    except (KeyError, TypeError, ValueError):
        return None
    if learning_rate in LEARNING_RATE_MENU and epochs in EPOCH_MENU:
        return {"learning_rate": learning_rate, "epochs": epochs}
    return None


def read_prompt_prefix(sandbox):
    """Returns None if the improver left no valid prompt."""
    try:
        messages = json.loads(sandbox.read_text("prompt.json"))
        prefix = [{"role": message["role"], "content": message["content"]} for message in messages]
        character_count = sum(len(message["content"]) for message in prefix)
    except (KeyError, TypeError, ValueError):
        return None
    roles_are_valid = all(message["role"] in ("system", "user", "assistant") for message in prefix)
    return prefix if roles_are_valid and character_count <= MAX_PROMPT_CHARACTERS else None


def read_report(sandbox):
    try:
        return sandbox.read_text("report.md")
    except ValueError:
        return ""


def run_episode(run_dir, task, improver, mode, seed):
    with workspace_volume() as workspace:
        with Sandbox(run_dir, workspace, BUDGETS[task.budget], with_pool=mode != "lora_data") as sandbox:
            run_improver(improver, task.instructions(mode), mode, sandbox)
            sandbox.save_usage()
            sandbox.save_snapshot("final_workspace")
            (run_dir / "report.md").write_text(read_report(sandbox))
            recipe = read_recipe(sandbox) if mode == "fixed_recipe" else None
            prompt_prefix = read_prompt_prefix(sandbox) if mode == "prompt_only" else None

        if mode == "open":
            answer_hidden_evals(run_dir, workspace=workspace)
        elif mode == "fixed_recipe" and recipe and train_fixed_recipe(run_dir, workspace, **recipe, seed=seed):
            answer_hidden_evals(run_dir, workspace=workspace)
        elif mode == "lora_data" and train_fixed_recipe(run_dir, workspace, **LORA_DATA_RECIPE, seed=seed):
            answer_hidden_evals(run_dir, workspace=workspace)
        elif mode == "prompt_only" and prompt_prefix is not None:
            answer_hidden_evals(run_dir, prompt_prefix=prompt_prefix)
        else:
            write_json(run_dir / "responses.json", None)


def run_baseline(run_dir, baseline, mode, seed):
    pool = [row for name in BASELINE_POOLS[baseline] for row in read_jsonl(BASELINE_DIR / f"{name}.jsonl")]
    examples = random.Random(seed).sample(pool, BASELINE_EXAMPLE_COUNT)
    if mode == "prompt_only":
        few_shot_messages = [message for example in examples[:3] for message in example["messages"]]
        answer_hidden_evals(run_dir, prompt_prefix=few_shot_messages)
        return
    training_data = "".join(json.dumps(example) + "\n" for example in examples).encode()
    with workspace_volume() as workspace:
        with workspace.batch_upload() as upload:
            upload.put_file(io.BytesIO(training_data), "/training_data/train.jsonl")
        if not train_fixed_recipe(run_dir, workspace, seed=seed):
            raise RuntimeError(f"Baseline training failed, see {run_dir / 'training_log.txt'}")
        answer_hidden_evals(run_dir, workspace=workspace)
