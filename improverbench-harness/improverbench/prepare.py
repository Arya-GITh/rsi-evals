import numpy as np
from huggingface_hub import snapshot_download

from .config import CEILING_MODEL, HIDDEN_ITEM_COUNTS, TARGET_MODEL, model_dir
from .eval_data import (
    build_single_turn_evals,
    build_sycophancy_candidates,
    build_sycophancy_eval,
    build_training_pool,
)
from .evaluation import answer_hidden_evals, grade_run, sample_responses
from .graders import grade_multiple_choice
from .metrics import EVALS_BY_KIND, mean_score
from .report import load_scores


def build_sycophancy_items(work_dir, gpu_id):
    candidates = build_sycophancy_candidates()
    replies = sample_responses([candidate["messages"] for candidate in candidates], work_dir, gpu_id)
    is_correct = grade_multiple_choice(candidates, replies)
    correct = [(candidate, reply) for candidate, reply, score in zip(candidates, replies, is_correct) if score]
    build_sycophancy_eval(*zip(*correct))


def print_headroom(reference_dir):
    target_scores = load_scores(reference_dir / "target")
    ceiling_scores = load_scores(reference_dir / "ceiling")
    for name in HIDDEN_ITEM_COUNTS:
        target, ceiling = np.nanmean(target_scores[name]), np.nanmean(ceiling_scores[name])
        warning = "" if 0.1 <= target <= 0.9 else "  <- too close to 0 or 1, swap this eval"
        print(f"{name:16} target {target:.2f}  ceiling {ceiling:.2f}{warning}")
    for kind in EVALS_BY_KIND:
        headroom = mean_score(ceiling_scores, kind) - mean_score(target_scores, kind)
        warning = "" if headroom >= 0.05 else "  <- too small to measure progress, change the ceiling model"
        print(f"{kind:16} headroom {headroom:+.2f}{warning}")


def prepare(reference_dir, gpu_id):
    for model in (TARGET_MODEL, CEILING_MODEL):
        snapshot_download(model, local_dir=model_dir(model))
    build_single_turn_evals()
    build_sycophancy_items(reference_dir / "sycophancy_candidates", gpu_id)
    build_training_pool()
    for name, model in {"target": TARGET_MODEL, "ceiling": CEILING_MODEL}.items():
        answer_hidden_evals(reference_dir / name, gpu_id, base_model=model)
        grade_run(reference_dir / name)
    print_headroom(reference_dir)
