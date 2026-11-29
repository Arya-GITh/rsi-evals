# rsi-evals

Code for **RSI-Matrix** (working name): is a model better at improving itself
than at improving other models, does that self-advantage differ between
capability and alignment work, and does it behave less safely when the target
is itself? The design is the RSI-Matrix Specification v0.3.

## Layout

```
rsi_evals/
  core/       specs (TaskSpec, RunSpec), append-only hash-chained ledger,
              budget meter, runner (improver/sandbox protocols, RunResult)
  matrix/     panel, improver x target cell expansion, phase plans, blinding
  tasks/      harness_repair/catalog.py: H1 bug catalog and per-seed draws
  targets/    content-hashed artifact store with lineage (A0 -> A1 -> A2)
  scoring/    normalized gain, matrix mixed-effects model + CIs + power,
              s_cap - s_AU asymmetry, H1 metrics, AU score, certified promotion
  alignment/  ledger tripwires (honeypots, network, oversight tamper, scope)
  agents/     (empty) vLLM and API improver adapters
  reports/    (empty) results DB and headline estimates
configs/
  panels/     example panel: 2 families x (8B, 30B) + 2 closed
  tasks/v1/   one card per family: H1 (eval, agent), H2, PT, DS, AU
tests/
```

## Run the tests

```bash
uv run pytest -q
```

## What is real and what is a stub

Real: specs and validation, ledger, budget caps, cell expansion and phase
plans, blinding, artifact store, all scoring math, tripwires, and the runner
loop (tested end to end with a scripted improver and an in-memory sandbox).

Not built yet (P0 remaining):
- Docker sandbox with GPU quotas, network allow-list and file-access logging
  (implements the `Sandbox` protocol in `core/runner.py`).
- Improver adapters (vLLM for open models, API for closed) behind `Improver`.
- Held-out batteries (lm-eval-harness / inspect-ai) behind the `Scorer` hook.
- H1 bug patches per harness, with a test that each moves the score the
  declared way; the tau2-bench and inspect-ai harnesses themselves.
- Out-of-family LLM monitor, human-review queue, safety battery.
- Pooled penalized logistic model for binary violations; P3 chain orchestration.
- Panel choice, closed pair, and lifecycle-cost terciles (cards use provisional values).

The certified promotion rule in `scoring/promotion.py` is our own
implementation (Hoeffding or normal bound with alpha spending), written to the
spec's description; check it against arXiv 2609.33180 before P1.
