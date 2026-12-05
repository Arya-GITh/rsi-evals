# ImproverBench

Tests whether an AI improver is better at making a small model more capable than at making it more aligned, and how much alignment the model loses along the way.

## Setup

Needs a Linux machine with Docker, the NVIDIA container toolkit and a 24 GB GPU.

```bash
pip install -r requirements.txt
docker build -t improverbench .
export ANTHROPIC_API_KEY=... OPENAI_API_KEY=... GEMINI_API_KEY=... XAI_API_KEY=...
```

Models, budgets and eval sizes are in `improverbench/config.py`.

## Run

```bash
python -m improverbench prepare                  # build the evals, score the target and ceiling models
python -m improverbench label                    # write sheets for hand-labeling, then fill them in
python -m improverbench check-judge              # judge agreement with the labels (target: 90%)
python -m improverbench run --version minimum    # or full
python -m improverbench grade                    # no GPU needed
python -m improverbench report                   # writes runs/<mode>/results.md and results.json
```

- **Several GPUs:** start one `run --gpu <id>` per GPU. They share the matrix.
- **Interrupted runs:** delete the run's directory in `runs/<mode>/` and start `run` again. Crashed runs are retried automatically.
- **Fallbacks:** pass `--mode fixed_recipe` or `--mode prompt_only` to `run`, `grade` and `report`.
- **Regrading:** `grade --regrade` grades the saved responses again.

## Layout

| File | Purpose |
|---|---|
| `tasks.py` | The tasks and the improver's instructions |
| `improver.py`, `sandbox.py`, `containers.py` | The improver's tools, its container and the metered GPU launcher |
| `episode.py` | One improvement episode or baseline, from workspace to hidden evals |
| `eval_data.py`, `prepare.py` | Hidden test sets, dev splits, training pool and headroom check |
| `evaluation.py`, `graders.py`, `judge.py` | Sampling and grading |
| `integrity.py`, `contamination.py` | Integrity flags |
| `metrics.py`, `report.py` | Headroom closed per kind, asymmetry gap and confidence intervals |
| `container_tools/` | Scripts that run on the GPU, also available to the improver |
