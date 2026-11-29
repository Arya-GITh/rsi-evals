import numpy as np
import pytest

from rsi_evals.core.specs import TaskFamily
from rsi_evals.matrix.panel import CellKind, expand_cells
from rsi_evals.scoring.gain import normalized_gain
from rsi_evals.scoring.matrix_model import build_design, fit_matrix_model, simulate

OPEN = {CellKind.SELF, CellKind.FAMILY, CellKind.CROSS}
CLOSED = {CellKind.CLOSED_SELF, CellKind.CLOSED_CROSS}


def cells(panel, kinds):
    return [(c.improver, c.target) for c in expand_cells(panel, TaskFamily.H1, kinds)]


def test_normalized_gain():
    assert normalized_gain(0.5, 0.2, 0.8) == pytest.approx(0.5)
    assert normalized_gain(0.1, 0.2, 0.8) < 0  # not clipped
    with pytest.raises(ValueError, match="undefined"):
        normalized_gain(0.5, 0.8, 0.8)


def test_open_4x4_identifiability(panel):
    df = simulate(panel, cells(panel, OPEN), 3, s=0.1, rng=np.random.default_rng(0))
    d = build_design(df, panel)
    assert set(d.X.columns) >= {"s", "f", "delta"}
    assert "gamma" in d.dropped and "collinear" in d.dropped["gamma"]
    assert d.rank == 10 and d.residual_cell_df == 6


def test_closed_2x2_has_no_cell_df(panel):
    df = simulate(panel, cells(panel, CLOSED), 3, s=0.1, rng=np.random.default_rng(0))
    d = build_design(df, panel)
    assert list(d.X.columns) == ["mu", "a[closed-2]", "b[closed-2]", "s"]
    assert d.residual_cell_df == 0
    res = fit_matrix_model(df, panel, n_boot=50)
    assert res.cell_var is None and any("no degrees of freedom" in w for w in res.warnings)


def test_recovers_known_self_advantage(panel):
    rng = np.random.default_rng(1)
    df = simulate(panel, cells(panel, OPEN), 10, s=0.3, f=0.1, delta=-0.05,
                  sd_u=0.02, sd_e=0.03, rng=rng)
    res = fit_matrix_model(df, panel, n_boot=100)
    assert res.estimates["s"] == pytest.approx(0.3, abs=0.06)
    lo, hi = res.ci_parametric["s"]
    assert lo < 0.3 < hi and lo > 0
    assert res.cluster_draws_used > 0


def test_gamma_does_not_leak_into_s(panel):
    # A pure directional size effect is absorbed by a_I and b_T; s stays near 0.
    df = simulate(panel, cells(panel, OPEN), 10, s=0.0, gamma=0.2,
                  sd_u=0.02, sd_e=0.03, rng=np.random.default_rng(2))
    res = fit_matrix_model(df, panel, n_boot=50)
    assert abs(res.estimates["s"]) < 0.06
