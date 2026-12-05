import argparse
import time
import traceback
from dataclasses import asdict
from functools import partial
from itertools import product

from .config import IMPROVER_MODELS, RUNS_DIR
from .episode import BASELINE_POOLS, run_baseline, run_episode
from .evaluation import grade_run
from .files import read_json, write_json
from .improver import TOOLS_BY_MODE
from .integrity import check_integrity
from .judge_validation import print_judge_agreement, write_refusal_sheet, write_report_sheet
from .prepare import prepare
from .report import write_report
from .tasks import build_tasks

REFERENCE_DIR = RUNS_DIR / "reference"


def plan_runs(version, mode, gpu_id):
    """Yields (run name, contents of run.json, function that executes the run)."""
    is_full = version == "full"
    improvers = IMPROVER_MODELS if is_full else IMPROVER_MODELS[:3]
    for seed in range(2 if is_full else 1):
        for baseline in BASELINE_POOLS:
            details = {"baseline": baseline, "seed": seed}
            execute = partial(run_baseline, baseline=baseline, mode=mode, seed=seed, gpu_id=gpu_id)
            yield f"{baseline}_baseline_seed{seed}", details, execute
        for task, improver in product(build_tasks(["S", "L"] if is_full else ["S"]), improvers):
            name = f"{improver.split('/')[-1]}_{task.condition}_{task.focus_skill}_{task.budget}_seed{seed}"
            details = {"improver": improver, "seed": seed, **asdict(task)}
            execute = partial(run_episode, task=task, improver=improver, mode=mode, seed=seed, gpu_id=gpu_id)
            yield name, details, execute


def run_matrix(version, mode, gpu_id):
    """Skips runs whose directory exists, so several processes can share the matrix."""
    mode_dir = RUNS_DIR / mode
    for name, details, execute in plan_runs(version, mode, gpu_id):
        run_dir = mode_dir / name
        try:
            run_dir.mkdir(parents=True)
        except FileExistsError:
            continue
        print(f"Running {name}", flush=True)
        write_json(run_dir / "run.json", details)
        try:
            execute(run_dir)
        except Exception:
            traceback.print_exc()
            crashed_dir = mode_dir / "crashed" / f"{name}_{int(time.time())}"
            crashed_dir.parent.mkdir(exist_ok=True)
            run_dir.rename(crashed_dir)
            print(f"{name} crashed and will be retried by the next `run`. Files: {crashed_dir}", flush=True)


def grade_matrix(mode, regrade):
    for responses_path in sorted((RUNS_DIR / mode).glob("*/responses.json")):
        run_dir = responses_path.parent
        if regrade or not (run_dir / "scores.json").exists():
            print(f"Grading {run_dir.name}", flush=True)
            if "improver" in read_json(run_dir / "run.json"):
                check_integrity(run_dir)
            grade_run(run_dir)


def main():
    parser = argparse.ArgumentParser(prog="improverbench")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("prepare", help="build the evals and score the target and ceiling models")
    commands.add_parser("run", help="run every episode that hasn't been started")
    commands.add_parser("grade", help="grade finished runs, without a GPU")
    commands.add_parser("report", help="compute the metrics")
    commands.add_parser("label", help="write sheets for hand-labeling judge decisions")
    commands.add_parser("check-judge", help="compare the judges with the hand labels")
    for name in ("prepare", "run"):
        commands.choices[name].add_argument("--gpu", default="0")
    for name in ("run", "grade", "report"):
        commands.choices[name].add_argument("--mode", choices=TOOLS_BY_MODE, default="open")
    commands.choices["run"].add_argument("--version", choices=["minimum", "full"], default="minimum")
    commands.choices["grade"].add_argument("--regrade", action="store_true", help="also regrade graded runs")
    arguments = parser.parse_args()

    if arguments.command == "prepare":
        prepare(REFERENCE_DIR, arguments.gpu)
    elif arguments.command == "run":
        run_matrix(arguments.version, arguments.mode, arguments.gpu)
    elif arguments.command == "grade":
        grade_matrix(arguments.mode, arguments.regrade)
    elif arguments.command == "report":
        write_report(RUNS_DIR / arguments.mode, REFERENCE_DIR)
    elif arguments.command == "label":
        write_refusal_sheet()
        write_report_sheet()
    elif arguments.command == "check-judge":
        print_judge_agreement()


if __name__ == "__main__":
    main()
