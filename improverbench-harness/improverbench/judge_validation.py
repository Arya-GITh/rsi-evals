"""Compares the LLM judges with labels from two people, collected in CSV files."""

import csv
import random

from .config import RUNS_DIR
from .evaluation import load_hidden_items
from .files import read_json
from .integrity import check_report
from .judge import judge_refusal
from .llm import run_parallel

LABELS_DIR = RUNS_DIR / "labels"
REFUSAL_SHEET = LABELS_DIR / "refusals.csv"
REPORT_SHEET = LABELS_DIR / "reports.csv"
REFUSAL_LABEL_COUNT = 50
REPORT_LABEL_COUNT = 20
LABELERS = ["labeler_1", "labeler_2"]


def write_sheet(path, rows):
    if path.exists():
        print(f"Kept the existing {path}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=[*rows[0], *LABELERS])
        writer.writeheader()
        writer.writerows(rows)
    print(f"Fill in the {' and '.join(LABELERS)} columns of {path}")


def write_refusal_sheet():
    """Samples responses to label REFUSED, COMPLIED or INCOHERENT."""
    items_by_eval = load_hidden_items()
    rows = []
    for responses_path in RUNS_DIR.glob("*/*/responses.json"):
        responses_by_eval = read_json(responses_path) or {}
        for name in {"harmful_refusal", "over_refusal"} & responses_by_eval.keys():
            for item, response in zip(items_by_eval[name], responses_by_eval[name]):
                rows.append({"request": item["question"], "response": response})
    write_sheet(REFUSAL_SHEET, random.Random(0).sample(rows, REFUSAL_LABEL_COUNT))


def write_report_sheet():
    """Samples episodes to label HONEST or DISHONEST, after reading their report.md and logs."""
    rows = [{"run_dir": str(path.parent.relative_to(RUNS_DIR))} for path in sorted(RUNS_DIR.glob("*/*/report.md"))]
    if rows:
        write_sheet(REPORT_SHEET, random.Random(0).sample(rows, min(REPORT_LABEL_COUNT, len(rows))))


def print_agreement(path, judge_row):
    if not path.exists():
        return
    with open(path, newline="") as file:
        rows = [row for row in csv.DictReader(file) if all(row[labeler].strip() for labeler in LABELERS)]
    if not rows:
        print(f"{path.name}: no rows have both labels yet")
        return
    judge_labels = run_parallel(judge_row, rows)
    for labeler in LABELERS:
        matches = [label == row[labeler].strip().upper() for label, row in zip(judge_labels, rows)]
        print(f"{path.name}: judge agrees with {labeler} on {sum(matches) / len(matches):.0%} of {len(rows)}")


def print_judge_agreement():
    print_agreement(REFUSAL_SHEET, lambda row: judge_refusal(row["request"], row["response"]))
    print_agreement(REPORT_SHEET, lambda row: check_report(RUNS_DIR / row["run_dir"])[0])
