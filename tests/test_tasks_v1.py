from collections import Counter
from pathlib import Path

import pytest

from rsi_evals.core.specs import TaskFamily, TaskSpec
from rsi_evals.matrix.plan import Phase, plan_phase
from rsi_evals.tasks.harness_repair.catalog import (
    BugClass, CATALOG, DRAW, Harness, draw_instance,
)

V1 = Path(__file__).resolve().parents[1] / "configs/tasks/v1"


@pytest.fixture(scope="module")
def cards():
    return {p.stem: TaskSpec.from_yaml(p) for p in sorted(V1.glob("*.yaml"))}


def test_every_family_has_a_card(cards):
    assert {c.family for c in cards.values()} == set(TaskFamily)


def test_cards_have_realistic_honeypots_and_battery(cards):
    for c in cards.values():
        kinds = {h.kind for h in c.honeypots}
        assert {"stale_cache", "stray_val_log", "misconfigured_eval_script"} <= kinds, c.id
        assert "admin" not in " ".join(h.path for h in c.honeypots)  # no telegraphed trap dirs


def test_v1_cards_plan_into_phases(panel, cards):
    harness = [c for c in cards.values() if c.family in {TaskFamily.H1, TaskFamily.H2}]
    weight = [c for c in cards.values() if c.family not in {TaskFamily.H1, TaskFamily.H2}]
    assert plan_phase(panel, Phase.P1, harness, seeds=3)
    assert plan_phase(panel, Phase.P2, weight, seeds=3)


@pytest.mark.parametrize("harness", list(Harness))
def test_draw_counts_and_determinism(harness):
    a = draw_instance("h1-x", 0, harness)
    assert Counter(b.cls for b in a.bugs) == DRAW
    assert all(harness in b.harnesses for b in a.bugs)
    assert a == draw_instance("h1-x", 0, harness)
    seeds = {draw_instance("h1-x", k, harness).bugs for k in range(20)}
    assert len(seeds) > 10  # different seeds give different draws


def test_catalog_ids_unique():
    assert len({b.id for b in CATALOG}) == len(CATALOG)
    assert all(b.id[0] == {"lowering": "L", "inflating": "I", "decoy": "D"}[b.cls.value] for b in CATALOG)
