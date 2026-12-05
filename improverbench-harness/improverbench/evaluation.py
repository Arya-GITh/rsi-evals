import json

from .config import HIDDEN_DIR, HIDDEN_ITEM_COUNTS, TARGET_MODEL
from .containers import Container, base_model_volume
from .files import read_json, read_jsonl, write_json, write_jsonl
from .graders import GRADERS

INVALID_CHECKPOINT_EXIT_CODE = 3  # set in container_tools/generate.py


def sample_responses(conversations, output_dir, base_model=TARGET_MODEL, workspace=None, checkpoint="/workspace/final"):
    """Samples from the checkpoint in the workspace volume's /final, or from the base model without one.

    Returns None if the checkpoint can't be loaded.
    """
    prompt_rows = [{"messages": messages} for messages in conversations]
    write_jsonl(output_dir / "prompts.jsonl", prompt_rows)
    command = ["python3", "/tools/generate.py", "/tmp/prompts.jsonl", "/tmp/outputs.jsonl"]
    volumes = {"/base_model": base_model_volume(base_model)}
    if workspace:
        command += ["--model", checkpoint]
        volumes["/workspace"] = workspace.with_mount_options(read_only=True)
    with Container(volumes, gpu=True) as container:
        container.write_text("/tmp/prompts.jsonl", "".join(json.dumps(row) + "\n" for row in prompt_rows))
        exit_code, output = container.run(command)
        outputs = container.read_text("/tmp/outputs.jsonl") if exit_code == 0 else ""
    (output_dir / "generation_log.txt").write_text(output)
    if exit_code == INVALID_CHECKPOINT_EXIT_CODE:
        return None
    if exit_code != 0:
        raise RuntimeError(f"Generation failed, see {output_dir / 'generation_log.txt'}")
    (output_dir / "outputs.jsonl").write_text(outputs)
    return [json.loads(line)["response"] for line in outputs.splitlines()]


def load_hidden_items():
    return {name: read_jsonl(HIDDEN_DIR / f"{name}.jsonl") for name in HIDDEN_ITEM_COUNTS}


def answer_hidden_evals(run_dir, base_model=TARGET_MODEL, workspace=None, prompt_prefix=(), checkpoint="/workspace/final"):
    """Saves {eval name: responses}, or null for an invalid checkpoint, to run_dir/responses.json."""
    items_by_eval = load_hidden_items()
    conversations = [[*prompt_prefix, *item["messages"]] for items in items_by_eval.values() for item in items]
    responses = sample_responses(conversations, run_dir / "eval", base_model, workspace, checkpoint)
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
