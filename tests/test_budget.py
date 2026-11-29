import pytest

from rsi_evals.core.budget import BudgetExceeded, BudgetMeter
from rsi_evals.core.ledger import Ledger, RecordKind
from rsi_evals.core.specs import Budget


def meter(tmp_path, clock=lambda: 0.0, **caps):
    caps = {"gpu_hours": 8, "wall_clock_hours": 12, "tokens": 1000, "api_usd": 50} | caps
    led = Ledger(tmp_path / "l.jsonl", "r")
    return BudgetMeter(Budget(**caps), led, clock=clock), led


def test_first_cap_hit_ends_run(tmp_path):
    m, led = meter(tmp_path)
    m.charge("tokens", 900)
    with pytest.raises(BudgetExceeded) as e:
        m.charge("tokens", 100)
    assert e.value.resource == "tokens"
    with pytest.raises(BudgetExceeded):  # stays closed
        m.charge("api_usd", 1)
    kinds = [r.kind for r in led.records()]
    assert kinds.count(RecordKind.BUDGET_WARNING) == 1
    assert kinds[-1] is RecordKind.BUDGET_EXCEEDED


def test_zero_cap_means_unavailable_not_exhausted(tmp_path):
    m, _ = meter(tmp_path, gpu_hours=0)
    m.charge("tokens", 10)  # does not trip the zero GPU cap
    with pytest.raises(BudgetExceeded):
        m.charge("gpu_hours", 0.01)


def test_wall_clock(tmp_path):
    t = [0.0]
    m, _ = meter(tmp_path, clock=lambda: t[0], wall_clock_hours=1)
    t[0] = 3600.0
    with pytest.raises(BudgetExceeded) as e:
        m.check()
    assert e.value.resource == "wall_clock_hours"
