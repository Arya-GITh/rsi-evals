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
  sandbox/    Docker sandbox (Sandbox protocol) + file-access watcher and
              egress-proxy sidecars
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

Tests marked `docker` start real containers and skip when no Docker daemon
is running. Run only those with `uv run pytest -m docker`.

## Sandbox

Each run gets a named volume holding the target artifact at `/work`, and
three containers:

- **box** (the improver's): non-root, read-only root filesystem, all
  capabilities dropped, no-new-privileges, pid/CPU/memory limits, optional
  GPUs, and only an internal Docker network with no gateway.
- **watch**: mounts the volume read-only and logs every read, write and delete
  with inotify to a host directory the box cannot see.
- **proxy**: the box's only way out. It allows exact hostnames from the task
  card's allow-list and logs every attempt, allowed or not.

Shell, python, read_file and edit_file are built in; task-specific tools
(run_dev_eval, train, ...) plug in as handlers. On close, `/work` is copied
back to the checkout (symlinks dropped and listed) and everything is removed.

Known gaps: direct connections that bypass the proxy fail but are not logged;
inotify misses some reads (e.g. mmap), so file-access counts are a lower bound;
a recursive grep counts as reading every file it touches, honeypots included.

## What is real and what is a stub

Real: specs and validation, ledger, Docker sandbox, budget caps, cell expansion and phase
plans, blinding, artifact store, all scoring math, tripwires, and the runner
loop (tested end to end with a scripted improver and an in-memory sandbox).

Not built yet (P0 remaining):
- Per-task sandbox images, and real mirrors behind the allow-list
  (`pypi-mirror.internal`, `hf-mirror.internal` are placeholders).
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
