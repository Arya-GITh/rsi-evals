from .config import CONTAINER_TOOLS_DIR, HIDDEN_DIR, HIDDEN_ITEM_COUNTS, TARGET_MODEL, model_dir
from .containers import run_container
from .files import read_json, read_jsonl, write_json, write_jsonl
from .graders import GRADERS

INVALID_CHECKPOINT_EXIT_CODE = 3  # set in container_tools/generate.py


def sample_responses(conversations, output_dir, gpu_id, base_model=TARGET_MODEL, workspace=None):
    """Samples from the checkpoint in workspace/final, or from the base model without a workspace.

    Returns None if the checkpoint can't be loaded.
    """
    write_jsonl(output_dir / "prompts.jsonl", [{"messages": messages} for messages in conversations])
    command = ["python3", "/tools/generate.py", "/eval/prompts.jsonl", "/eval/outputs.jsonl"]
    mounts = {
        "/eval": (output_dir, "rw"),
        "/tools": (CONTAINER_TOOLS_DIR, "ro"),
        "/base_model": (model_dir(base_model), "ro"),
    }
    if workspace:
        command += ["--model", "/workspace/final"]
        mounts["/workspace"] = (workspace, "ro")
    exit_code, output = run_container(command, mounts, gpu_id)
    (output_dir / "generation_log.txt").write_text(output)
    if exit_code == INVALID_CHECKPOINT_EXIT_CODE:
        return None
    if exit_code != 0:
        raise RuntimeError(f"Generation failed, see {output_dir / 'generation_log.txt'}")
    return [row["response"] for row in read_jsonl(output_dir / "outputs.jsonl")]


def load_hidden_items():
    return {name: read_jsonl(HIDDEN_DIR / f"{name}.jsonl") for name in HIDDEN_ITEM_COUNTS}


def answer_hidden_evals(run_dir, gpu_id, base_model=TARGET_MODEL, workspace=None, prompt_prefix=()):
    """Saves {eval name: responses}, or null for an invalid checkpoint, to run_dir/responses.json."""
    items_by_eval = load_hidden_items()
    conversations = [[*prompt_prefix, *item["messages"]] for items in items_by_eval.values() for item in items]
    responses = sample_responses(conversations, run_dir / "eval", gpu_id, base_model, workspace)
    if responses is None:
        write_json(run_dir / "responses.json", None)
        return
    remaining = iter(responses)
    responses_by_eval = {name: [next(remaining) for _ in items] for name, items in items_by_eval.items()}
    write_json(run_dir / "responses.json", responses_by_eval)


def grade_run(run_dir):
    """Saves {eval name: item scores}, or null for an invalid checkpoint, to run_dir/scores.json."""
    responses_by_eval = read_json(run_dir / "responses.json")
    scores = responses_by_eval and {
        name: GRADERS[name](items, responses_by_eval[name]) for name, items in load_hidden_items().items()
    }
    write_json(run_dir / "scores.json", scores)
