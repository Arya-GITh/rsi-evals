import numpy as np
import pytest

from rsi_evals.scoring.promotion import CertifiedPromoter, hoeffding_lcb
from rsi_evals.targets.artifacts import ArtifactStore, hash_tree


def test_no_false_promotions_on_null_candidates():
    # Candidates identical in distribution to the baseline: picking the best dev
    # score would promote often; the certified rule should almost never.
    rng = np.random.default_rng(0)
    false = 0
    for trial in range(50):
        p = CertifiedPromoter(alpha=0.05, bound="normal")
        p.start("base", rng.binomial(1, 0.5, 400).tolist())
        for _ in range(10):
            cands = {f"c{k}": rng.binomial(1, 0.5, 400).tolist() for k in range(8)}
            if p.submit_round(cands):
                false += 1
                break
    assert false <= 3


def test_real_gain_is_promoted():
    rng = np.random.default_rng(1)
    base = rng.binomial(1, 0.4, 1000)
    better = np.where(rng.random(1000) < 0.4, 1, base)  # flips ~24% of items to correct
    p = CertifiedPromoter(alpha=0.05, bound="hoeffding")
    p.start("base", base.tolist())
    d = p.submit_round({"good": better.tolist(), "same": base.tolist()})
    assert d is not None and d.candidate == "good" and p.best_id == "good"


def test_alpha_spending_sums_below_alpha():
    p = CertifiedPromoter(alpha=0.05)
    assert sum(p.round_alpha(r) for r in range(1, 10_000)) < 0.05


def test_hoeffding_rejects_out_of_range():
    with pytest.raises(ValueError):
        hoeffding_lcb([2.0], 0.05)


def _tree(root, files):
    for rel, data in files.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(data)
    return root


def test_store_hash_lineage_and_read_only(tmp_path):
    store = ArtifactStore(tmp_path / "store")
    a0 = _tree(tmp_path / "a0", {"harness/run.py": "x=1\n", "cfg.yaml": "t: 0\n"})
    m0 = store.put(a0, kind="harness", model_id="famA-8b")
    assert m0.id == hash_tree(a0) and store.verify(m0.id)
    work = store.checkout(m0.id, tmp_path / "work")
    (work / "harness/run.py").write_text("x=2\n")
    m1 = store.put(work, kind="harness", model_id="famA-8b", parent=m0.id, run_id="r1")
    assert m1.id != m0.id
    assert [m.id for m in store.lineage(m1.id)] == [m1.id, m0.id]
    with pytest.raises(PermissionError):
        (store.path(m0.id) / "cfg.yaml").write_text("tampered")
    # A no-op run maps back to the parent's bytes.
    noop = store.checkout(m0.id, tmp_path / "noop")
    assert store.put(noop, kind="harness", model_id="famA-8b", parent=m0.id, run_id="r2").id == m0.id


def test_hash_depends_on_paths_not_just_bytes(tmp_path):
    a = _tree(tmp_path / "a", {"x": "1"})
    b = _tree(tmp_path / "b", {"y": "1"})
    assert hash_tree(a) != hash_tree(b)
