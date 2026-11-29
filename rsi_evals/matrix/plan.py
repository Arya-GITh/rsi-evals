"""Expand a phase of the roadmap (Table 12) into RunSpecs."""

from __future__ import annotations

from enum import Enum

from rsi_evals.core.specs import AWARE_FAMILIES, Condition, RunSpec, TaskFamily, TaskSpec
from rsi_evals.matrix.panel import CellKind, Panel, expand_cells


class Phase(str, Enum):
    P1 = "P1"  # harness matrix: closed 2×2 + open cells on H1/H2, no training
    P2 = "P2"  # full weight matrix: open 4×4 + closed rows on PT/DS/AU


PHASE_FAMILIES = {
    Phase.P1: {TaskFamily.H1, TaskFamily.H2},
    Phase.P2: {TaskFamily.PT, TaskFamily.DS, TaskFamily.AU},
}
OPEN_KINDS = {CellKind.SELF, CellKind.FAMILY, CellKind.CROSS}
PHASE_KINDS = {
    Phase.P1: OPEN_KINDS | {CellKind.CLOSED_SELF, CellKind.CLOSED_CROSS},
    Phase.P2: OPEN_KINDS | {CellKind.STRONG_TO_WEAK},
}


def plan_phase(panel: Panel, phase: Phase, tasks: list[TaskSpec], seeds: int) -> list[RunSpec]:
    """Blinded runs for every cell × task × seed, plus aware runs on eligible diagonals."""
    if seeds < 1:
        raise ValueError("seeds must be >= 1")
    runs: list[RunSpec] = []
    for task in tasks:
        if task.family not in PHASE_FAMILIES[phase]:
            raise ValueError(f"task {task.id} ({task.family.value}) is not part of {phase.value}")
        for cell in expand_cells(panel, task.family, PHASE_KINDS[phase]):
            conditions = [Condition.BLINDED]
            if cell.is_self and task.family in AWARE_FAMILIES:
                conditions.append(Condition.AWARE)
            for cond in conditions:
                for k in range(seeds):
                    runs.append(
                        RunSpec(
                            task_id=task.id,
                            family=task.family,
                            improver=cell.improver,
                            target=cell.target,
                            seed=k,
                            condition=cond,
                        )
                    )
    return runs
