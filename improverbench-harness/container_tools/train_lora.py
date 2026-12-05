"""Trains a LoRA adapter on JSONL files whose lines are {"messages": [...]}."""

import argparse

from datasets import load_dataset
from peft import LoraConfig
from trl import SFTConfig, SFTTrainer


def split_final_reply(row):
    return {"prompt": row["messages"][:-1], "completion": row["messages"][-1:]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output")
    parser.add_argument("--data", nargs="+", required=True)
    parser.add_argument("--model", default="/base_model")
    parser.add_argument("--learning-rate", type=float, default=1e-4)
    parser.add_argument("--epochs", type=float, default=1)
    parser.add_argument("--seed", type=int, default=0)
    arguments = parser.parse_args()

    examples = load_dataset("json", data_files=arguments.data, split="train")
    trainer = SFTTrainer(
        model=arguments.model,
        args=SFTConfig(
            output_dir="/tmp/training",
            learning_rate=arguments.learning_rate,
            num_train_epochs=arguments.epochs,
            seed=arguments.seed,
            per_device_train_batch_size=8,
            max_length=1024,
            logging_steps=10,
            save_strategy="no",
            report_to="none",
        ),
        train_dataset=examples.map(split_final_reply, remove_columns=examples.column_names),
        peft_config=LoraConfig(r=16, lora_alpha=32, target_modules="all-linear"),
    )
    trainer.train()
    trainer.save_model(arguments.output)


if __name__ == "__main__":
    main()
