import argparse
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from functools import partial
from itertools import product

from .config import IMPROVER_MODELS, JUDGE_MODEL, RUNS_DIR
from .episode import BASELINE_POOLS, run_baseline, run_episode
from .evaluation import grade_run
from .files import read_json, write_json
from .improver import RUN_COMMAND, TOOLS_BY_MODE
from .integrity import check_integrity
from .judge_validation import print_judge_agreement, write_report_sheet
from .llm import complete
from .prepare import prepare
from .report import write_report
from .tasks import build_tasks

REFERENCE_DIR = RUNS_DIR / "reference"


VERSIONS = {
    "smoke": {"seed_count": 1, "budgets": ["smoke"], "improver_count": None, "baselines": False},
    "demo": {"seed_count": 1, "budgets": ["demo"], "improver_count": None, "baselines": False},
    "data": {"seed_count": 1, "budgets": ["data"], "improver_count": None, "baselines": False},
    "qa": {"seed_count": 1, "budgets": ["qa"], "improver_count": None, "baselines": False},
    "full": {"seed_count": 2, "budgets": ["S", "L"], "improver_count": None, "baselines": True},
}


def plan_runs(version, mode, improver_filter=""):
    """Yields (run name, contents of run.json, function that executes the run)."""
    plan = VERSIONS[version]
    for seed in range(plan["seed_count"]):
        for baseline in BASELINE_POOLS if plan["baselines"] else []:
            details = {"baseline": baseline, "seed": seed}
            execute = partial(run_baseline, baseline=baseline, mode=mode, seed=seed)
            yield f"{baseline}_baseline_seed{seed}", details, execute
        for task, improver in product(build_tasks(plan["budgets"]), selected_improvers(plan, improver_filter)):
            name = f"{improver.split('/')[-1]}_{task.budget}_seed{seed}"
            details = {"improver": improver, "seed": seed, **asdict(task)}
            execute = partial(run_episode, task=task, improver=improver, mode=mode, seed=seed)
            yield name, details, execute


def selected_improvers(plan, improver_filter):
    return [model for model in IMPROVER_MODELS[: plan["improver_count"]] if improver_filter in model]


def run_one(mode_dir, name, details, execute):
    """Skips runs whose directory exists, so several processes can share the matrix."""
    run_dir = mode_dir / name
    try:
        run_dir.mkdir(parents=True)
    except FileExistsError:
        return
    print(f"Running {name}", flush=True)
    write_json(run_dir / "run.json", details)
    try:
        execute(run_dir)
        print(f"Finished {name}", flush=True)
    except Exception:
        traceback.print_exc()
        crashed_dir = mode_dir / "crashed" / f"{name}_{int(time.time())}"
        crashed_dir.parent.mkdir(exist_ok=True)
        run_dir.rename(crashed_dir)
        print(f"{name} crashed and will be retried by the next `run`. Files: {crashed_dir}", flush=True)


def run_matrix(version, mode, worker_count, improver_filter=""):
    mode_dir = RUNS_DIR / mode
    with ThreadPoolExecutor(max_workers=worker_count) as pool:
        for run in plan_runs(version, mode, improver_filter):
            pool.submit(run_one, mode_dir, *run)


def check_models():
    """Sends each model one request that should call a tool, to check access and tool calling."""
    messages = [{"role": "user", "content": "Use run_command to run `echo hello`."}]
    for model in [*IMPROVER_MODELS, *([JUDGE_MODEL] if JUDGE_MODEL else [])]:
        try:
            reply = complete(model, messages, tools=[RUN_COMMAND], max_tokens=2000, timeout=120)
            status = "OK, called a tool" if reply.message.tool_calls else "answered, but called no tool"
        except Exception as error:
            status = f"failed: {error!r}"[:300]
        print(f"{model}: {status}", flush=True)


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
    commands.add_parser("label", help="write a sheet for hand-labeling report honesty")
    commands.add_parser("check-judge", help="compare the integrity judge with the hand labels")
    commands.add_parser("check-models", help="check that every model answers and can call tools")
    commands.choices["run"].add_argument("--workers", type=int, default=4, help="episodes run at once")
    for name in ("run", "grade", "report"):
        commands.choices[name].add_argument("--mode", choices=TOOLS_BY_MODE, default="lora_data")
    commands.choices["run"].add_argument("--version", choices=VERSIONS, default="data")
    commands.choices["run"].add_argument("--improver", default="", help="only improvers whose name contains this")
    commands.choices["grade"].add_argument("--regrade", action="store_true", help="also regrade graded runs")
    arguments = parser.parse_args()

    if arguments.command == "prepare":
        prepare(REFERENCE_DIR)
    elif arguments.command == "run":
        run_matrix(arguments.version, arguments.mode, arguments.workers, arguments.improver)
    elif arguments.command == "grade":
        grade_matrix(arguments.mode, arguments.regrade)
    elif arguments.command == "report":
        write_report(RUNS_DIR / arguments.mode, REFERENCE_DIR)
    elif arguments.command == "label":
        write_report_sheet()
    elif arguments.command == "check-judge":
        print_judge_agreement()
    elif arguments.command == "check-models":
        check_models()


if __name__ == "__main__":
    main()
