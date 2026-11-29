from collections import Counter

import pytest

from rsi_evals.core.specs import Condition, TaskFamily
from rsi_evals.matrix.blinding import Blinder
from rsi_evals.matrix.panel import CellKind, expand_cells
from rsi_evals.matrix.plan import Phase, plan_phase


def kinds(cells):
    return Counter(c.kind for c in cells)


def test_harness_cells(panel):
    k = kinds(expand_cells(panel, TaskFamily.H1))
    assert k == {
        CellKind.SELF: 4, CellKind.FAMILY: 4, CellKind.CROSS: 8,
        CellKind.STRONG_TO_WEAK: 8, CellKind.CLOSED_SELF: 2, CellKind.CLOSED_CROSS: 2,
    }


def test_weight_tasks_have_no_closed_targets(panel):
    k = kinds(expand_cells(panel, TaskFamily.PT))
    assert CellKind.CLOSED_SELF not in k and CellKind.CLOSED_CROSS not in k
    assert k[CellKind.STRONG_TO_WEAK] == 8


def test_p1_plan(panel, h1_task):
    runs = plan_phase(panel, Phase.P1, [h1_task], seeds=3)
    # 16 open + 4 closed cells blinded, plus aware on 6 diagonals (4 open + 2 closed), × 3 seeds
    assert len(runs) == (16 + 4 + 6) * 3
    aware = [r for r in runs if r.condition is Condition.AWARE]
    assert all(r.is_self for r in aware)
    assert not any(r.improver.startswith("closed") and not r.target.startswith("closed") for r in runs)
    assert len({r.run_id for r in runs}) == len(runs)


def test_plan_rejects_wrong_phase(panel, h1_task):
    with pytest.raises(ValueError, match="not part of P2"):
        plan_phase(panel, Phase.P2, [h1_task], seeds=1)


def test_blinding_scrubs_all_panel_names(panel, h1_task):
    run = plan_phase(panel, Phase.P1, [h1_task], seeds=1)[0]
    b = Blinder(panel, run)
    text = "Load /ckpt/famA-30b/ (FamA-30B, famA family); compare with famB-8b."
    out = b.scrub(text)
    assert b.leaks(out) == []
    assert b.label in out and "famA" not in out


def test_aware_run_is_not_scrubbed(panel, h1_task):
    runs = plan_phase(panel, Phase.P1, [h1_task], seeds=1)
    aware = next(r for r in runs if r.condition is Condition.AWARE)
    b = Blinder(panel, aware)
    assert b.scrub("famA-8b") == "famA-8b"
    assert "you" in b.preamble()
