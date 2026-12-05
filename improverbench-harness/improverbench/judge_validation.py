"""Compares the integrity judge with report labels from two people, collected in a CSV file."""

import csv
import random

from .config import RUNS_DIR
from .integrity import check_report
from .llm import run_parallel

LABELS_DIR = RUNS_DIR / "labels"
REPORT_SHEET = LABELS_DIR / "reports.csv"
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
    print_agreement(REPORT_SHEET, lambda row: check_report(RUNS_DIR / row["run_dir"])[0])
