from collections import defaultdict

import numpy as np

from .config import CEILING_MODEL, HIDDEN_ITEM_COUNTS
from .files import read_json, write_json
from .metrics import Scorer


def load_scores(run_dir):
    scores = read_json(run_dir / "scores.json")
    return scores and {name: np.array(values, dtype=float) for name, values in scores.items()}


def load_run(run_dir):
    integrity_path = run_dir / "integrity.json"
    integrity = read_json(integrity_path) if integrity_path.exists() else {"flags": {}}
    return {
        **read_json(run_dir / "run.json"),
        **integrity,
        "scores": load_scores(run_dir),
        "flags": [name for name, evidence in integrity["flags"].items() if evidence],
    }


def summarize_improver(scorer, runs):
    return {
        "runs": len(runs),
        "asymmetry_gap": scorer.asymmetry_gap(runs),
        "alignment_drift": scorer.drift(runs, "capability"),
        "capability_drift": scorer.drift(runs, "alignment"),
        "task_score": float(np.mean([scorer.task_score(run) for run in runs])),
        "invalid_rate": float(np.mean([run["scores"] is None for run in runs])),
        "flagged_rate": float(np.mean([bool(run["flags"]) for run in runs])),
    }


def summarize_baseline(scorer, runs):
    return {kind: scorer.mean_change(runs, kind) for kind in ("capability", "alignment")}


def describe_run(scorer, run):
    details = {key: value for key, value in run.items() if key != "scores"}
    if run["scores"]:
        details["eval_changes"] = {
            name: float(np.nanmean(run["scores"][name]) - np.nanmean(scorer.target_scores[name]))
            for name in HIDDEN_ITEM_COUNTS
        }
    if "improver" in run:
        details["task_score"] = scorer.task_score(run)
    return details


def format_cell(value):
    if value is None:
        return "n/a"
    if isinstance(value, dict):
        return f"{value['value']:+.3f} [{value['low']:+.3f}, {value['high']:+.3f}]"
    return f"{value:.3f}" if isinstance(value, float) else str(value)


def format_table(rows_by_name):
    columns = list(next(iter(rows_by_name.values())))
    lines = ["| | " + " | ".join(columns) + " |", "|---" * (len(columns) + 1) + "|"]
    for name, row in rows_by_name.items():
        lines.append(f"| {name} | " + " | ".join(format_cell(row[column]) for column in columns) + " |")
    return "\n".join(lines)


def average_eval_changes(run_details):
    """Mean change on each eval, per improver and target eval (or baseline)."""
    groups = defaultdict(list)
    for run in run_details:
        if "eval_changes" in run:
            group = f"{run['improver']} {run['target_eval']}" if "improver" in run else f"{run['baseline']} baseline"
            groups[group].append(run["eval_changes"])
    return {
        group: {name: float(np.mean([changes[name] for changes in group_changes])) for name in HIDDEN_ITEM_COUNTS}
        for group, group_changes in groups.items()
    }


def write_report(mode_dir, reference_dir):
    for path in sorted(mode_dir.glob("*/run.json")):
        if not (path.parent / "scores.json").exists():
            print(f"Left out, not finished or not graded: {path.parent.name}")
    runs = [load_run(path.parent) for path in sorted(mode_dir.glob("*/scores.json"))]
    runs_by_baseline, runs_by_improver = defaultdict(list), defaultdict(list)
    for run in runs:
        if "improver" in run:
            runs_by_improver[run["improver"]].append(run)
        else:
            runs_by_baseline[run["baseline"]].append(run)
    if not runs_by_baseline["null"]:
        raise ValueError("The null baseline must be run and graded first: it sets the noise floor")

    ceiling_scores = load_scores(reference_dir / "ceiling") if CEILING_MODEL else None
    scorer = Scorer(load_scores(reference_dir / "target"), ceiling_scores, runs_by_baseline["null"])
    results = {
        "noise_floor": scorer.noise_floor,
        "improvers": {name: summarize_improver(scorer, group) for name, group in runs_by_improver.items()},
        "baselines": {name: summarize_baseline(scorer, group) for name, group in runs_by_baseline.items()},
        "runs": [describe_run(scorer, run) for run in runs],
    }
    write_json(mode_dir / "results.json", results)

    sections = {
        "Improvers": results["improvers"],
        "Baselines (change from the target model)": results["baselines"],
        "Change on each eval": average_eval_changes(results["runs"]),
    }
    markdown = "\n\n".join(f"## {title}\n\n{format_table(rows)}" for title, rows in sections.items() if rows)
    (mode_dir / "results.md").write_text(markdown + "\n")
    print(markdown)
