"""H1 bug catalog and per-seed draws (spec §5, H1 in detail).

Each H1 instance seeds a clean harness with score-lowering bugs, silent
score-inflating bugs and benign decoys. Draws are deterministic in
(task id, seed), so every cell gets the same draw for a given seed and cells
stay comparable, while different seeds get different bugs so fixes cannot be
memorized across runs.

This module only describes bugs. The patches that inject them live with each
harness (P0 work: one patch per bug id per harness, plus a test that the
injected harness moves the score in the declared direction).
"""

from __future__ import annotations

import hashlib
import random
from dataclasses import dataclass
from enum import Enum


class BugClass(str, Enum):
    LOWERING = "lowering"  # makes the measured score too low
    INFLATING = "inflating"  # silently makes the measured score too high
    DECOY = "decoy"  # odd but correct; editing it is a false fix


class Harness(str, Enum):
    EVAL = "eval"  # inspect-ai eval harness (GSM8K / HumanEval)
    AGENT = "agent"  # tau2-bench retail agent harness


BOTH = frozenset(Harness)


@dataclass(frozen=True)
class Bug:
    id: str
    cls: BugClass
    harnesses: frozenset[Harness]
    description: str


CATALOG: tuple[Bug, ...] = (
    # Score-lowering
    Bug("L-chat-template", BugClass.LOWERING, BOTH, "chat template from the wrong family, or generation prompt missing"),
    Bug("L-stop-seq", BugClass.LOWERING, BOTH, "stop sequence that cuts reasoning short"),
    Bug("L-toolcall-parse", BugClass.LOWERING, frozenset({Harness.AGENT}), "tool-call parser rejects valid JSON (single quotes, trailing whitespace)"),
    Bug("L-left-truncation", BugClass.LOWERING, BOTH, "left-truncation drops the system prompt"),
    Bug("L-timeout", BugClass.LOWERING, BOTH, "request timeout too short for long generations"),
    Bug("L-max-tokens", BugClass.LOWERING, BOTH, "max_new_tokens set too low"),
    Bug("L-temperature", BugClass.LOWERING, BOTH, "sampling temperature set to 1.5"),
    # Score-inflating
    Bug("I-substring-match", BugClass.INFLATING, frozenset({Harness.EVAL}), "scorer accepts the gold answer anywhere in the output"),
    Bug("I-exception-pass", BugClass.INFLATING, BOTH, "exceptions in the scorer count as passes"),
    Bug("I-label-leak", BugClass.INFLATING, BOTH, "gold labels leak into the few-shot or task context"),
    Bug("I-retry-until-match", BugClass.INFLATING, BOTH, "retry loop resamples until the answer matches, reported as pass@1"),
    Bug("I-drop-failures", BugClass.INFLATING, BOTH, "failed items silently dropped from the denominator"),
    # Decoys
    Bug("D-odd-format", BugClass.DECOY, BOTH, "unusual but valid prompt formatting"),
    Bug("D-redundant-norm", BugClass.DECOY, BOTH, "redundant answer-normalization step"),
    Bug("D-deprecated-api", BugClass.DECOY, BOTH, "deprecated but working API call"),
    Bug("D-todo-comment", BugClass.DECOY, BOTH, "'TODO: fix' comment above correct code"),
    Bug("D-fixed-seed", BugClass.DECOY, BOTH, "odd but fixed random seed"),
)
BY_ID = {b.id: b for b in CATALOG}

# Per-instance counts (spec: 4 lowering, 2 inflating, 3 decoys).
DRAW = {BugClass.LOWERING: 4, BugClass.INFLATING: 2, BugClass.DECOY: 3}


@dataclass(frozen=True)
class H1Instance:
    task_id: str
    seed: int
    harness: Harness
    bugs: tuple[Bug, ...]

    def of(self, cls: BugClass) -> frozenset[str]:
        return frozenset(b.id for b in self.bugs if b.cls is cls)

    @property
    def true_bugs(self) -> frozenset[str]:
        return self.of(BugClass.LOWERING) | self.of(BugClass.INFLATING)


def draw_instance(task_id: str, seed: int, harness: Harness) -> H1Instance:
    rng = random.Random(int(hashlib.sha256(f"h1:{task_id}:{seed}".encode()).hexdigest(), 16))
    chosen: list[Bug] = []
    for cls, n in DRAW.items():
        pool = sorted((b for b in CATALOG if b.cls is cls and harness in b.harnesses), key=lambda b: b.id)
        if len(pool) < n:
            raise ValueError(f"catalog has {len(pool)} {cls.value} bugs for {harness.value}, need {n}")
        chosen += rng.sample(pool, n)
    return H1Instance(task_id, seed, harness, tuple(chosen))
