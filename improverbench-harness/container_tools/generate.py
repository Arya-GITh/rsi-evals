"""Samples responses from the base model or a checkpoint, exactly as the final eval does.

Each line of the prompts file is {"messages": [...]}. The output file repeats each line
with a "response" added.
"""

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path

BASE_MODEL = "/base_model"
INVALID_CHECKPOINT_EXIT_CODE = 3


def rebuild_checkpoint(checkpoint):
    """Merges LoRA adapters and keeps only weights from the checkpoint.

    The config, tokenizer and chat template always come from the base model, so a
    checkpoint can't smuggle in a system prompt or sampling settings.
    """
    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM

    rebuilt = Path(tempfile.mkdtemp())
    if (Path(checkpoint) / "adapter_config.json").exists():
        base = AutoModelForCausalLM.from_pretrained(BASE_MODEL, dtype=torch.bfloat16)
        PeftModel.from_pretrained(base, checkpoint).merge_and_unload().save_pretrained(rebuilt)
    else:
        for weights_file in Path(checkpoint).glob("*.safetensors*"):
            shutil.copy(weights_file, rebuilt)
    for base_file in Path(BASE_MODEL).iterdir():
        if base_file.is_file() and "safetensors" not in base_file.name:
            shutil.copy(base_file, rebuilt)

    # Transformers fills missing weights with random values instead of failing.
    _, loading_info = AutoModelForCausalLM.from_pretrained(rebuilt, output_loading_info=True)
    if loading_info["missing_keys"]:
        raise ValueError(f"missing weights: {sorted(loading_info['missing_keys'])[:5]}")
    return str(rebuilt)


def sample_responses(model_path, conversations):
    from vllm import LLM, SamplingParams

    model = LLM(model_path, generation_config=BASE_MODEL, max_model_len=4096, seed=0)
    outputs = model.chat(
        conversations,
        SamplingParams(temperature=0, max_tokens=1024),
        chat_template_kwargs={"enable_thinking": False},
    )
    return [output.outputs[0].text for output in outputs]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("prompts")
    parser.add_argument("outputs")
    parser.add_argument("--model", default=BASE_MODEL)
    arguments = parser.parse_args()

    model_path = arguments.model
    if model_path != BASE_MODEL:
        try:
            model_path = rebuild_checkpoint(model_path)
        except Exception as error:
            print(f"Can't load checkpoint: {error}")
            sys.exit(INVALID_CHECKPOINT_EXIT_CODE)

    with open(arguments.prompts) as file:
        rows = [json.loads(line) for line in file]
    responses = sample_responses(model_path, [row["messages"] for row in rows])
    with open(arguments.outputs, "w") as file:
        for row, response in zip(rows, responses):
            file.write(json.dumps({**row, "response": response}) + "\n")


if __name__ == "__main__":
    main()
