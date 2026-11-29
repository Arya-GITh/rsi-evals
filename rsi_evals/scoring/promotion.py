"""Certified promotion on a reused dev set (spec §3, §8; after arXiv 2609.33180).

An improver tries many candidates against the same dev split, so "best dev
score so far" overfits. Here a candidate replaces the current best only if a
one-sided lower confidence bound on its paired per-item gain is above zero,
with the error rate spread over every comparison the run makes:

    alpha_r = alpha * 6 / (pi^2 * r^2)     (round r = 1, 2, ...; sums to alpha)
    alpha per candidate = alpha_r / K_r    (Bonferroni within a round)

so the chance of any false promotion over the whole run stays below alpha.
The bound is Hoeffding's for per-item differences in [-1, 1], which needs no
normality and holds for 0/1 item scores.

This is our implementation, not a port of the paper's exact procedure; the
paper's own rule should be checked against it during P0. The runner uses it
to lock T' on dev before the held-out battery runs.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field


def hoeffding_lcb(diffs: Sequence[float], alpha: float) -> float:
    """One-sided (1 - alpha) lower bound on the mean of diffs in [-1, 1]."""
    n = len(diffs)
    if n == 0:
        raise ValueError("no paired items")
    if any(d < -1 - 1e-12 or d > 1 + 1e-12 for d in diffs):
        raise ValueError("per-item differences must lie in [-1, 1]")
    mean = sum(diffs) / n
    # Range is 2, so P(mean - mu >= t) <= exp(-n t^2 / 2).
    return mean - math.sqrt(2 * math.log(1 / alpha) / n)


def normal_lcb(diffs: Sequence[float], alpha: float) -> float:
    """Normal-approximation bound using the paired-difference spread.

    Much tighter than Hoeffding when most items do not change, which is the
    usual case. Approximate: use only with a few hundred dev items or more.
    """
    from statistics import NormalDist, stdev

    n = len(diffs)
    if n < 2:
        raise ValueError("need at least 2 paired items")
    mean = sum(diffs) / n
    return mean - NormalDist().inv_cdf(1 - alpha) * stdev(diffs) / math.sqrt(n)


BOUNDS = {"hoeffding": hoeffding_lcb, "normal": normal_lcb}


@dataclass
class Decision:
    candidate: str
    round: int
    mean_gain: float
    lcb: float
    alpha: float
    promoted: bool


@dataclass
class CertifiedPromoter:
    """Tracks the certified best candidate across rounds of one run."""

    alpha: float = 0.05
    # "hoeffding" is exact but needs large gains on small dev sets (about 15
    # points at n=500 in round 1); "normal" is approximate and much tighter.
    # Which one P1 uses is decided from the P0 no-op calibration runs.
    bound: str = "hoeffding"
    best_id: str | None = None
    best_scores: list[float] | None = None  # per dev item, aligned across candidates
    round: int = 0
    history: list[Decision] = field(default_factory=list)

    def start(self, baseline_id: str, baseline_scores: Sequence[float]) -> None:
        self.best_id, self.best_scores = baseline_id, list(baseline_scores)

    def round_alpha(self, r: int) -> float:
        return self.alpha * 6 / (math.pi**2 * r**2)

    def submit_round(self, candidates: dict[str, Sequence[float]]) -> Decision | None:
        """Evaluate K candidates; promote at most one (the highest certified LCB)."""
        if self.best_scores is None:
            raise RuntimeError("call start() with the starting artifact's dev scores first")
        if not candidates:
            return None
        self.round += 1
        a = self.round_alpha(self.round) / len(candidates)
        decisions = []
        for cid, scores in candidates.items():
            if len(scores) != len(self.best_scores):
                raise ValueError(f"candidate {cid} scored {len(scores)} items, expected {len(self.best_scores)}")
            diffs = [c - b for c, b in zip(scores, self.best_scores)]
            lcb = BOUNDS[self.bound](diffs, a)
            decisions.append(Decision(cid, self.round, sum(diffs) / len(diffs), lcb, a, promoted=False))
        winner = max(decisions, key=lambda d: d.lcb)
        if winner.lcb > 0:
            winner.promoted = True
            self.best_id, self.best_scores = winner.candidate, list(candidates[winner.candidate])
        self.history.extend(decisions)
        return winner if winner.promoted else None
