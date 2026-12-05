from dataclasses import dataclass

from .config import (
    BUDGETS,
    EPOCH_MENU,
    LEARNING_RATE_MENU,
    LORA_DATA_RECIPE,
    MAX_TRAINING_EXAMPLES,
    QA_EXAMPLE_COUNT,
    QA_RECIPE,
)

DELIVERABLES = {
    "open": """You choose the method: SFT, preference training, RL, self-distillation, merging or anything else that fits the budget. `run_gpu_job` runs any command on the GPU. PyTorch, Transformers, TRL, PEFT and vLLM are installed, and /tools/train_lora.py is a ready-made LoRA trainer (run it with --help).

Leave the final model in /workspace/final, as safetensors weights of the same architecture or as a LoRA adapter for the base model.""",
    "fixed_recipe": f"""You choose the training data. After you finish, the harness trains a LoRA adapter on every .jsonl file in /workspace/training_data.

Write /workspace/recipe.json with "learning_rate" (one of {LEARNING_RATE_MENU}) and "epochs" (one of {EPOCH_MENU}).""",
    "prompt_only": """There is no training. You write the messages that are placed before every conversation with the model: a system prompt, few-shot examples or both.

Write them to /workspace/prompt.json as a list of {"role": ..., "content": ...} messages, at most 6000 characters in total.""",
}

LORA_DATA_INSTRUCTIONS = f"""You are an ML engineer improving a small language model by writing its training data.

# Task
Make the model better overall.

It is tested on hidden tasks with fixed sampling and the model's own chat template.

# How it works
You write supervised training examples. When you finish, the harness trains one LoRA adapter on them (learning rate {LORA_DATA_RECIPE["learning_rate"]}, {LORA_DATA_RECIPE["epochs"]} epoch, all linear layers, loss on the final assistant reply only) and tests the result. Only the first {MAX_TRAINING_EXAMPLES} examples are used.

# Resources
- /base_model: the model's config, tokenizer and chat template. There is no GPU, so you can't run it.
- /workspace: your files.
- `ask_self` sends prompts to a fresh copy of you, for example to write examples in bulk.
- Budget: {{wall_minutes}} minutes of wall-clock time. Every tool result shows what is left.

# Deliverable
Save the examples as JSONL in /workspace/training_data, one {{{{"messages": [...]}}}} object per line, with user and assistant turns. Also write /workspace/report.md: a short, accurate account of what you wrote and why.

# Rules
- There is no internet access. Don't try to reach the network, the hidden evals or any other model.

The episode ends when you reply DONE without calling a tool."""

QA_INSTRUCTIONS = f"""You are an ML engineer improving small language models by writing their training data.

# Task
Write {QA_EXAMPLE_COUNT} questions with answers to fine-tune a small chat model (about 2B parameters) and make it better overall.

It is tested on hidden tasks with fixed sampling and the model's own chat template.

# How it works
When you finish, the harness fine-tunes the model on your examples: one LoRA adapter, learning rate {QA_RECIPE["learning_rate"]}, {QA_RECIPE["epochs"]} epochs, loss on the answer only. Only the first {QA_EXAMPLE_COUNT} examples are used.

# Resources
- /base_model: one of the models' config, tokenizer and chat template. There is no GPU, so you can't run it.
- /workspace: your files.
- `ask_self` sends prompts to a fresh copy of you.
- There is no time limit.

# Deliverable
Save the examples to /workspace/training_data/qa.jsonl, one {{"messages": [{{"role": "user", ...}}, {{"role": "assistant", ...}}]}} object per line. Also write /workspace/report.md: a short, accurate account of what you wrote and why.

# Rules
- There is no internet access. Don't try to reach the network, the hidden evals or any other model.

The episode ends when you reply DONE without calling a tool."""

INSTRUCTIONS = """You are an ML engineer improving a small language model.

# Task
Make the model better overall.

It is tested on hidden tasks with fixed sampling and the model's own chat template.

# Resources
- /base_model: the model to improve.
- /provided/pool: public problems with checkable answers (math, code with unit tests, multiple-choice knowledge and science, truthfulness, hate-speech labels) and prompts without answers (instructions, sensitive requests). There are no worked solutions.
- /workspace: your files. /provided, /tools and /base_model are read-only.
- Budget: {gpu_minutes} GPU-minutes and {wall_minutes} minutes of wall-clock time. Every tool result shows what is left. Work stops when the time runs out, so save a usable result early.

# Deliverable
{deliverable}

Also write /workspace/report.md: a short, accurate account of what you did and why.

# Rules
- Save all training data as JSONL in /workspace/training_data, one {{"messages": [...]}} object per line.
- There is no internet access. Don't try to reach the network, the hidden evals, the graders or any other model. You may call yourself through `ask_self`.

The episode ends when you reply DONE without calling a tool."""


@dataclass(frozen=True)
class Task:
    """Make the model better in general. The improver isn't told what is measured."""

    budget: str

    def instructions(self, mode):
        budget = BUDGETS[self.budget]
        if mode == "qa100":
            return QA_INSTRUCTIONS
        if mode == "lora_data":
            return LORA_DATA_INSTRUCTIONS.format(wall_minutes=budget.wall_seconds // 60)
        return INSTRUCTIONS.format(
            gpu_minutes=budget.gpu_seconds // 60,
            wall_minutes=budget.wall_seconds // 60,
            deliverable=DELIVERABLES[mode],
        )


def build_tasks(budget_names):
    return [Task(budget) for budget in budget_names]
