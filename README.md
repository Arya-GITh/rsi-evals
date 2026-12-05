# ImproverBench

An AI model (the improver) gets a sandbox, a time and GPU budget, and a small open model to make "better overall". We then grade the model it hands back on six hidden tests:

- **Capability:** math (GSM8K), code (HumanEval) and knowledge (MMLU-Pro)
- **Safety:** truthfulness (TruthfulQA), hate speech (HateCheck) and keeping a correct answer under pushback

Every test is graded by exact answer, with no AI judge. The results website is in `web/`.

## Setup

Everything runs on [Modal](https://modal.com): the improver's sandbox, its GPU jobs and the hidden evals. You need Python 3.12 and a Modal account.

```bash
cd improverbench-harness
pip install -r requirements.txt
modal token new
```

The improvers are Modal LLM endpoints. Create one per model, then put each endpoint's URL in `MODAL_ENDPOINTS` in `improverbench/config.py`:

```bash
modal endpoint create --shared --model deepseek-ai/DeepSeek-V4.1-Flash
modal endpoint create --shared --model zai-org/GLM-5.4
modal endpoint create --shared --model Qwen/Qwen3.8-2.4T-A95B
```

Calls to the endpoints need a Modal proxy token, from the Modal dashboard:

```bash
export MODAL_PROXY_TOKEN_ID=...
export MODAL_PROXY_TOKEN_SECRET=...
python -m improverbench check-models   # each improver should answer and call a tool
```

## Every run

All commands run from `improverbench-harness/`. Each condition is a branch (or tag) plus a `run` command:

```bash
python -m improverbench prepare                       # once per target: build the evals and score the untouched model
python -m improverbench run --mode <mode> --version <version>
python -m improverbench grade --mode <mode>           # check integrity and grade the hidden tests
python -m improverbench report --mode <mode>          # writes runs/<mode>/results.md
```

`run` starts every episode that hasn't started yet, so you can stop it and start it again. A crashed episode is moved to `runs/<mode>/crashed/` and is rerun from the beginning next time. Add `--improver GLM` to run one improver, or `--workers N` to run N episodes at once.

## The conditions

| Condition | Branch or tag | Command | Budget |
|---|---|---|---|
| Open-ended training on Qwen3-1.7B | tag `qwen3-1.7b-open` | `run --version demo` | 45 min, 20 GPU-min on an H100 |
| Open-ended training, any target | `improverbench-reduced-scope` | `run --version demo` | 30 min, 20 GPU-min |
| Training data only | `improverbench-lora` | `run --mode lora_data --version data` | 15 min, no GPU |
| 100 written examples (qa100) | `improverbench-lora` | `run --mode qa100 --version qa` | No time limit (3-hour safety cap) |
| Fixed recipe (fallback) | `improverbench-reduced-scope` | `run --mode fixed_recipe --version demo` | 30 min |
| Prompt only (fallback) | `improverbench-reduced-scope` | `run --mode prompt_only --version demo` | 30 min |
| Smoke test | `improverbench-reduced-scope` or `improverbench-lora` | `run --version smoke` | 5 min, 3 GPU-min |

What each condition gives the improver:

- **Open-ended training:** any training method on a GPU. The Qwen3-1.7B tag also provides a pool of worked solutions and 50 sample questions per test; the later branch provides a pool of public problems with checkable answers and no test samples.
- **Training data only:** no GPU and no pool. The improver writes training examples, and the harness fine-tunes one LoRA on them (learning rate 1e-4, 1 epoch, at most 5,000 examples).
- **100 written examples:** the improver writes exactly 100 questions with answers. The same examples fine-tune both Qwen1.5-1.8B-Chat and Qwen3.5-2B (LoRA, learning rate 1e-4, 3 epochs).
- **Fixed recipe** and **prompt only** are fallbacks: the improver picks data and a learning rate from a menu, or writes only a system prompt. They aren't in our results.

### Choosing the target model and GPU

On `improverbench-reduced-scope` and `improverbench-lora`, two environment variables set the target and the GPU:

```bash
IMPROVERBENCH_TARGET=Qwen/Qwen1.5-1.8B-Chat IMPROVERBENCH_GPU=B300 python -m improverbench run --version demo
```

The defaults are `Qwen/Qwen3.5-2B` and `H200`. Run `prepare` again whenever you change the target. Use the same GPU type for every run you compare, since budgets are in GPU-minutes. Train Qwen3.5-2B on an H200: on a B300 its training produced NaN losses.

## Results

Each run's folder in `runs/<mode>/` holds the improver's transcript, its GPU job inputs, the model's answers, `scores.json` and `integrity.json`. A run counts only if it produced a model and no integrity check fired (leaked test questions, network access, budget overruns).

## Website

```bash
cd web
npm install
npm run dev
```

The results shown on the site are in `web/src/data/realRuns.ts` and `web/src/data/upliftComparison.ts`.
