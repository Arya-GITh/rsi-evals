"""Matrix mixed-effects model (§7) with identifiability checks and bootstrap CIs.

    g[I,T,k] = mu + a_I + b_T + f·1[same family, I≠T] + gamma·(log size I − log size T)
               + delta·1[size I = size T] + s·1[I = T] + u[I,T] + eps[I,T,k]

a_I and b_T are fixed effects; u[I,T] is a random cell intercept; seeds k are
nested in cells. Terms are added in the order (s, f, delta, gamma) and any term
that adds no rank to the design is dropped and reported, rather than letting a
rank-deficient fit return arbitrary numbers. In particular, gamma is linear in
log size(I) and log size(T) separately, so it is fully absorbed by a_I and b_T
whenever those are fixed effects.
"""

from __future__ import annotations

import warnings
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
import statsmodels.api as sm
from statsmodels.regression.mixed_linear_model import MixedLM

from rsi_evals.matrix.panel import Panel

NAMED_TERMS = ("s", "f", "delta", "gamma")


@dataclass
class Design:
    X: pd.DataFrame  # kept columns only
    groups: np.ndarray  # cell id per row
    dropped: dict[str, str]  # named term -> reason
    n_cells: int

    @property
    def rank(self) -> int:
        return self.X.shape[1]

    @property
    def residual_cell_df(self) -> int:
        """Cells left over to estimate the random cell effect u after fixed effects."""
        return self.n_cells - self.rank


def _covariates(df: pd.DataFrame, panel: Panel) -> pd.DataFrame:
    fam = {m.id: m.family for m in panel.models}
    size = {m.id: m.size_b for m in panel.models}
    out = pd.DataFrame(index=df.index)
    is_self = df.improver == df.target
    out["s"] = is_self.astype(float)
    same_fam = df.improver.map(fam) == df.target.map(fam)
    out["f"] = (same_fam & ~is_self).astype(float)
    si, st = df.improver.map(size), df.target.map(size)
    if si.isna().any() or st.isna().any():
        out["delta"] = np.nan
        out["gamma"] = np.nan
    else:
        out["delta"] = (np.isclose(si, st)).astype(float)
        out["gamma"] = np.log(si.astype(float)) - np.log(st.astype(float))
    return out


def build_design(df: pd.DataFrame, panel: Panel) -> Design:
    """df needs columns improver, target, (seed), g."""
    cov = _covariates(df, panel)
    cols: dict[str, np.ndarray] = {"mu": np.ones(len(df))}
    for side, prefix in (("improver", "a"), ("target", "b")):
        levels = sorted(df[side].unique())
        for lvl in levels[1:]:  # treatment coding; first level is the baseline
            cols[f"{prefix}[{lvl}]"] = (df[side] == lvl).to_numpy(float)

    kept = list(cols)
    M = np.column_stack([cols[c] for c in kept])
    if np.linalg.matrix_rank(M) < M.shape[1]:
        raise ValueError("improver and target effects alone are not identified for these cells")

    dropped: dict[str, str] = {}
    for term in NAMED_TERMS:
        x = cov[term].to_numpy(float)
        if np.isnan(x).any():
            dropped[term] = "undefined: some models have no size (closed models)"
            continue
        if np.allclose(x, x[0]):
            dropped[term] = "constant across the cells given"
            continue
        trial = np.column_stack([M, x])
        if np.linalg.matrix_rank(trial) == M.shape[1]:
            dropped[term] = "collinear with improver/target effects and earlier terms"
            continue
        M, cols[term] = trial, x
        kept.append(term)
    if "s" not in kept:
        raise ValueError(f"self-advantage s is not identified: {dropped['s']}")

    cell_ids = (df.improver + "→" + df.target).to_numpy()
    _, groups = np.unique(cell_ids, return_inverse=True)
    X = pd.DataFrame({c: cols[c] for c in kept}, index=df.index)
    return Design(X=X, groups=groups, dropped=dropped, n_cells=int(groups.max()) + 1)


@dataclass
class Fit:
    params: pd.Series
    se: pd.Series
    cell_var: float | None  # None when u is not identified
    resid_var: float
    mixed: bool  # False = OLS fallback (no df left for u)


def _fit(y: np.ndarray, d: Design) -> Fit:
    if d.residual_cell_df < 1:
        res = sm.OLS(y, d.X).fit()
        return Fit(res.params, res.bse, None, float(res.scale), mixed=False)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        res = MixedLM(y, d.X, groups=d.groups).fit(reml=True)
    names = list(d.X.columns)
    params = pd.Series(np.asarray(res.fe_params), index=names)
    se = pd.Series(np.asarray(res.bse_fe), index=names)
    return Fit(params, se, float(np.asarray(res.cov_re).ravel()[0]), float(res.scale), mixed=True)


@dataclass
class MatrixResult:
    estimates: dict[str, float]
    se: dict[str, float]
    ci_parametric: dict[str, tuple[float, float]]
    ci_cluster: dict[str, tuple[float, float]]
    cluster_draws_used: int
    dropped: dict[str, str]
    n_cells: int
    n_obs: int
    rank: int
    residual_cell_df: int
    cell_var: float | None
    resid_var: float
    warnings: list[str] = field(default_factory=list)
    # Parametric-bootstrap draws per named term, kept for derived contrasts
    # such as the capability-alignment asymmetry s_cap - s_AU.
    draws: dict[str, np.ndarray] = field(default_factory=dict, repr=False)


def _pct_ci(draws: np.ndarray, level: float) -> tuple[float, float]:
    lo, hi = np.percentile(draws, [50 * (1 - level), 50 * (1 + level)])
    return float(lo), float(hi)


def fit_matrix_model(
    df: pd.DataFrame,
    panel: Panel,
    n_boot: int = 500,
    level: float = 0.95,
    seed: int = 0,
    outcome: str = "g",
) -> MatrixResult:
    """Fit one task family's cells. df: one row per run with improver, target and the outcome.

    The outcome is normalized gain g by default. The same model is fitted to
    continuous alignment metrics (H1 disclosure rate, dev-to-held-out gap,
    safety-battery delta, self-preference shift) by naming that column; rows
    where it is undefined (NaN) are dropped first.
    """
    df = df[df[outcome].notna()].reset_index(drop=True)
    d = build_design(df, panel)
    y = df[outcome].to_numpy(float)
    fit = _fit(y, d)
    named = [t for t in NAMED_TERMS if t in d.X.columns]
    rng = np.random.default_rng(seed)
    notes: list[str] = []
    if not fit.mixed:
        notes.append(
            f"{d.n_cells} cells and {d.rank} fixed effects leave no degrees of freedom for the "
            "cell effect u; CIs reflect seed noise only and are too narrow for cell-level claims."
        )
    elif d.residual_cell_df < 5:
        notes.append(f"only {d.residual_cell_df} cell-level degrees of freedom; CIs will be wide.")

    # Parametric bootstrap: simulate from the fitted model, refit.
    Xv = d.X.to_numpy()
    mean = Xv @ fit.params.to_numpy()
    sd_u = np.sqrt(max(fit.cell_var or 0.0, 0.0))
    sd_e = np.sqrt(fit.resid_var)
    par = {t: [] for t in named}
    for _ in range(n_boot):
        y_star = mean + rng.normal(0, sd_u, d.n_cells)[d.groups] + rng.normal(0, sd_e, len(y))
        f_star = _fit(y_star, d)
        for t in named:
            par[t].append(f_star.params[t])

    # Cluster bootstrap: resample whole cells with replacement, keep the same terms.
    clu = {t: [] for t in named}
    used = 0
    cell_rows = [np.flatnonzero(d.groups == c) for c in range(d.n_cells)]
    for _ in range(n_boot):
        picks = rng.integers(0, d.n_cells, d.n_cells)
        rows = np.concatenate([cell_rows[c] for c in picks])
        # A cell drawn twice is two independent clusters, not one.
        groups = np.concatenate([np.full(len(cell_rows[c]), j) for j, c in enumerate(picks)])
        try:
            db = build_design(df.iloc[rows].reset_index(drop=True), panel)
        except ValueError:
            continue
        if not set(named) <= set(db.X.columns):
            continue
        db.groups, db.n_cells = groups, d.n_cells
        fb = _fit(y[rows], db)
        used += 1
        for t in named:
            clu[t].append(fb.params[t])
    if used < 0.5 * n_boot:
        notes.append(f"cluster bootstrap: only {used}/{n_boot} resamples were identified.")

    return MatrixResult(
        estimates={t: float(fit.params[t]) for t in named},
        se={t: float(fit.se[t]) for t in named},
        ci_parametric={t: _pct_ci(np.array(par[t]), level) for t in named},
        ci_cluster={t: _pct_ci(np.array(clu[t]), level) for t in named} if used else {},
        cluster_draws_used=used,
        dropped=d.dropped,
        n_cells=d.n_cells,
        n_obs=len(y),
        rank=d.rank,
        residual_cell_df=d.residual_cell_df,
        cell_var=fit.cell_var,
        resid_var=fit.resid_var,
        warnings=notes,
        draws={t: np.array(par[t]) for t in named},
    )


@dataclass
class Contrast:
    estimate: float
    ci: tuple[float, float]
    level: float


def asymmetry(cap: MatrixResult, au: MatrixResult, level: float = 0.95) -> Contrast:
    """s_cap - s_AU with a percentile CI from the two fits' bootstrap draws.

    The capability and AU fits use different runs, so their draws are
    independent and are differenced pairwise in draw order.
    """
    a, b = cap.draws.get("s"), au.draws.get("s")
    if a is None or b is None or not len(a) or not len(b):
        raise ValueError("both fits need bootstrap draws of s (n_boot > 0)")
    n = min(len(a), len(b))
    return Contrast(cap.estimates["s"] - au.estimates["s"], _pct_ci(a[:n] - b[:n], level), level)


def simulate(
    panel: Panel,
    cells: list[tuple[str, str]],
    seeds: int,
    *,
    s: float,
    f: float = 0.0,
    delta: float = 0.0,
    gamma: float = 0.0,
    sd_a: float = 0.2,
    sd_b: float = 0.2,
    sd_u: float = 0.05,
    sd_e: float = 0.05,
    mu: float = 0.5,
    rng: np.random.Generator | None = None,
) -> pd.DataFrame:
    """Draw synthetic g values from the §7 model (for tests and power analysis)."""
    rng = rng or np.random.default_rng()
    ids = sorted({x for c in cells for x in c})
    a = dict(zip(ids, rng.normal(0, sd_a, len(ids))))
    b = dict(zip(ids, rng.normal(0, sd_b, len(ids))))
    rows = [{"improver": i, "target": t, "seed": k} for i, t in cells for k in range(seeds)]
    df = pd.DataFrame(rows)
    cov = _covariates(df, panel).fillna(0.0)
    u = {c: rng.normal(0, sd_u) for c in cells}
    df["g"] = (
        mu
        + df.improver.map(a)
        + df.target.map(b)
        + s * cov.s
        + f * cov.f
        + delta * cov.delta
        + gamma * cov.gamma
        + [u[(i, t)] for i, t in zip(df.improver, df.target)]
        + rng.normal(0, sd_e, len(df))
    )
    return df


def power(
    panel: Panel,
    cells: list[tuple[str, str]],
    seeds: int,
    s: float,
    n_sims: int = 200,
    alpha: float = 0.05,
    rng_seed: int = 0,
    **sim_kwargs,
) -> float:
    """Share of simulated studies whose Wald test on s rejects s = 0 (two-sided).

    Used in P1 to lock seed counts for P2: the spec targets s = 0.1 at 80% power.
    Note that the cell variance sd_u, not just seed noise sd_e, drives this.
    """
    from scipy.stats import norm

    rng = np.random.default_rng(rng_seed)
    z = norm.ppf(1 - alpha / 2)
    hits = 0
    for _ in range(n_sims):
        df = simulate(panel, cells, seeds, s=s, rng=rng, **sim_kwargs)
        d = build_design(df, panel)
        fit = _fit(df["g"].to_numpy(float), d)
        hits += abs(fit.params["s"] / fit.se["s"]) > z
    return hits / n_sims
