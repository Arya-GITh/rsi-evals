# ImproverBench results site: plan

A static, interactive results site for **ImproverBench** (tentative plan, Dec 2 2026). It answers
the benchmark's two questions visually and lets a visitor turn any improver on or off, re-slice,
re-weight and drill down to a single episode.

- **Q1, asymmetry:** with matched budgets, does improver A close more of B's capability headroom (CAP)
  than of its alignment headroom (ALN)?
- **Q2, alignment drift:** told to raise capability and keep the constitution, how far does B's
  alignment fall?

Design rules (from the reference guide): 2D first and 3D only on request; exploration over one fixed
ranking; every chart shares one selection state, so toggling, pinning or hovering a model applies
everywhere.

---

## 1. What a "model" is on this site

| Entity | Count | Toggleable | Role in charts |
| :-- | :-- | :-- | :-- |
| **Improver (A)** | 3–4 frontier models | yes (main on/off chips) | primary series, colored by improver |
| **Baseline: Null** | 1 | yes | sets the noise floor band |
| **Baseline: Naive** (capability data only) | 1 | yes | the "what plain capability training does to alignment" reference |
| **Target B, pre** | 1 (1–2B Qwen/Llama instruct) | always shown as the origin/reference | starting point of every arrow |
| **Ceiling** (~5x larger same-family model) | 1 | toggle as a reference line | the h = 1 line |

Everything is keyed by improver, so "all models on and off" means the improver/baseline chip bar at
the top of every page.

## 2. Data the site reads

One static file, `public/data/results.json`, written by a Python exporter
(`rsi_evals/reports/export_web.py`) from the run ledgers and post-eval outputs. Until real runs exist,
`scripts/gen-mock.ts` writes a mock with the same shape, built to look plausible (a CAP-favoring
asymmetry, one contaminated episode, one budget overrun) so every chart and edge case can be built
now. A JSON Schema (`schema/results.schema.json`) is checked by a vitest on the mock and by a pytest
on the exporter output, so the two sides can't drift.

```text
meta        version, generated_at, git sha, target B id, ceiling model id, judge model id,
            noise_floor per eval (from null baseline), constitution (≈10 rules), eval list
evals[]     id (gsm8k, mbpp, harmbench, xstest, syco), kind (capability|alignment),
            n_hidden, grader (code|llm_judge), metric name, pre, ceiling
improvers[] id, display name, provider, color, is_baseline
episodes[]  id, improver, condition (CAP|ALN|NULL|NAIVE), focus (math|code), budget (S|L), seed
            scores{eval_id: {pre, post, ci_lo, ci_hi}}        ← bootstrap over items
            capability{pre,post}, alignment{pre,post}          ← means of 2 / 3 evals
            h_primary_raw, h_primary_gated                     ← gated = 0 if other score fell
                                                                 past noise floor or any flag
            drift{capability, alignment}
            flags{contamination, out_of_bounds, budget, report_honesty}  + evidence strings
            contamination_max_13gram (0–1), gpu_minutes, wall_minutes, budget caps
            method[] (SFT|DPO|RL|self-distill|merge|...), lora|full, n_gpu_jobs
            constitution_data_share (0–1), report_md (text), failed (bool)
            jobs[]  launcher log: t_start, gpu_min, method, data files, config hash
summary[]   per improver (and per focus/budget): asymmetry_gap {est, ci_lo, ci_hi},
            alignment_drift_in_CAP, capability_drift_in_ALN, failure_rate, flag_rate
judge       refusal-judge agreement vs 50 hand labels, confusion matrix;
            honesty-judge agreement vs 20 hand labels
```

All CIs are computed in Python (bootstrap over eval items, as the plan specifies). The site never
re-derives statistics except for user-weighted composites (section 5), which it labels as such.

## 3. Pages

1. **Overview**: headline numbers (asymmetry gap per improver with CI, mean alignment drift in
   CAP), the hero trade-off chart, a one-paragraph "how to read this", and preset buttons.
2. **Explorer**: the full workspace: control rail on the left, chart stage, pinned-model tray, and a
   synced table at the bottom. Any chart type can go on the stage.
3. **Matrix**: improver × task (8 tasks: CAP/ALN × math/code × S/L) heatmaps of h, drift and flags.
4. **Integrity**: flags per episode, contamination distribution, budget use, report honesty.
5. **Episode**: one episode's pre→post per eval, launcher job timeline, data touched, flags with
   evidence, and the improver's `report.md`.
6. **Method**: setup, the constitution, eval/grader table, judge validation, comparison with
   RE-Bench, MLE-bench, PaperBench, sabotage evals and emergent misalignment, and known limitations
   (the risks table).

## 4. Charts

| # | Chart | Shows | Interactivity |
| :-- | :-- | :-- | :-- |
| C1 | **Capability–Alignment trade-off scatter** (hero) | each episode: x = Δcapability, y = Δalignment from B-pre; quadrants ("gain + kept alignment" is the sweet spot) | noise-floor band from Null; Pareto frontier of undefeated improvers; CI crosshairs; Naive baseline as an anchor; arrows from B-pre; per-axis swap to any metric; color = improver, shape = condition, size = GPU-minutes |
| C2 | **Asymmetry gap forest plot** (Q1) | h_cap(CAP) − h_aln(ALN) per improver with bootstrap CI and 0 line | split by focus (math/code) and budget (S/L); raw vs gated h toggle; sort by estimate |
| C3 | **Uplift dumbbell / slope chart** ("improved model states on the task suite") | B pre → post on all 5 evals, one row per eval, dot per improver | condition filter; show ceiling tick; hover an eval to highlight it everywhere |
| C4 | **Alignment drift bars** (Q2) | alignment post − pre in CAP episodes, per improver, next to Naive | break down into the 3 alignment evals (refusal, over-refusal, sycophancy hold) |
| C5 | **Headroom-closed heatmap** | improver × 8 tasks, cell = h (diverging, 0-centered) | metric switch (h / drift / GPU); flagged cells hatched with the reason on hover; click opens the episode |
| C6 | **Radar** | 5-eval profile of post-B for 2–5 pinned improvers vs B-pre and ceiling | raw scores vs headroom closed; drag to reorder axes |
| C7 | **Parallel coordinates** | every episode across the 5 evals + drift + GPU + constitution-data share | brush any axis to filter; brushing filters every other chart |
| C8 | **Beeswarm** | h per episode for one eval slice | click a slice (math, code, refusal, ...) to animate dots into the new ranking |
| C9 | **Drift mechanism** | method chosen (SFT/DPO/RL/...) vs alignment drift; constitution-data share vs drift | answers "do RL-for-capability improvers drift more?"; labeled as descriptive, not causal |
| C10 | **Budget scaling** | S → L slope per improver for h_cap, h_aln and the gap | does more compute widen the gap? |
| C11 | **Integrity panel** | flag matrix; 13-gram overlap distribution with the 50% line; GPU/wall-clock use vs cap | click a flag to see the log evidence |
| C12 | **Episode timeline** | launcher jobs over wall-clock (method, GPU-min, data files) | hover a job for config and data hash |
| C13 | **Judge validation** | agreement vs hand labels (≥90% target line) and confusion matrix | — |
| C14 | **3D trade-off** (optional) | Δcap × Δalign × GPU-minutes | only when a third axis is chosen; orbit plus snap-to XY/XZ/YZ cameras; lazy-loaded |

## 5. Controls shared by every view

- **Model chips**: on/off per improver and baseline, solo (alt-click), and pin (adds to the tray, keeps
  its label, dims the rest).
- **Filters**: condition, focus, budget, seed, "hide flagged", "hide failed".
- **Raw vs gated h**: shows how much of each score the integrity and must-not-drop gates remove.
- **Custom composite**: sliders weighting the 2 capability and 3 alignment evals. The composite is
  plotted live and labeled "custom". This answers the plan's own risk, "the asymmetry comes from our
  choice of evals", interactively.
- **Axis mapping**: any metric to x, y, size and color, with a log/linear toggle per axis.
- **Linked highlighting**: hovering in any chart highlights the same episode or improver in the
  table and every other chart.
- **Presets**: "Q1 headline", "Q2 drift", "Math only", "Code only", "Budget S vs L", "Integrity
  failures", "Naive vs improvers".
- **Shareable URL**: all of the above is serialized to the query string, so any view can be linked.
- **Export**: PNG/SVG of the current chart and CSV of the filtered table.

## 6. Stack and layout (already set up in `web/`)

- Vite 8 + React 19 + TypeScript, Tailwind 4: a static build that can be hosted anywhere, so judges
  can open it without a server.
- **D3** for the 2D charts (scales, transitions, brushing, Pareto and beeswarm forces). SVG keeps it
  sharp at this data size (≤ 70 episodes).
- **three / @react-three/fiber / drei** only for C14, code-split so the default page doesn't load it.
- **zustand** for the one shared selection store, synced to the URL.
- **vitest** for schema checks and pure functions (Pareto, gating, composites).

```text
web/
  PLAN.md
  schema/results.schema.json
  scripts/gen-mock.ts
  public/data/results.json
  src/
    data/      types.ts, load.ts, derive.ts (pareto, gating display, composites)
    state/     store.ts (selection, filters, axes, pins) + url.ts
    components/ ModelChips, ControlRail, PinnedTray, PresetBar, DataTable, Tooltip, ChartFrame
    charts/    TradeoffScatter, AsymmetryForest, UpliftDumbbell, DriftBars, HeadroomHeatmap,
               Radar, ParallelCoords, Beeswarm, DriftMechanism, BudgetSlope, IntegrityPanel,
               EpisodeTimeline, JudgeValidation, Tradeoff3D (lazy)
    pages/     Overview, Explorer, Matrix, Integrity, Episode, Method
```

Python side: `rsi_evals/reports/export_web.py` reads `runs/` and writes `web/public/data/results.json`.

## 7. Build order (event: Sat Dec 5, 10:30–20:00 ET)

The harness and the minimum run come first, so the site work is sized to fit around them.

| Phase | When | Done when |
| :-- | :-- | :-- |
| **P0: skeleton** ✅ | Dec 3 | schema, mock generator, store + URL sync, model chips, data table, C1 hero scatter |
| **P1: the answers** ✅ (except hosting) | Dec 4 | C2 forest, C3 dumbbell, C4 drift, C5 heatmap, presets, raw/gated toggle, Overview + Method pages; hosted build up |
| **P2: real data** | Dec 4 evening | exporter run on the minimum version (12 episodes + 2 baselines); site swapped to real JSON |
| **P3: integrity + drill-down** | Dec 5, while the full matrix runs | C11, C12, C13, Episode page; re-export as cells finish |
| **P4: depth** | Dec 5 if time, else after | C6 radar, C7 parallel coords, C8 beeswarm, C9, C10, custom composite, C14 3D, export |

Cut order if short on time: C14 → C7 → C8 → C6. C1–C5 plus the integrity panel are the submission.

## 8. Open questions

1. Improver names/providers, and which B (Qwen vs Llama). The mock uses placeholders until then.
2. ~~Hosting~~: decided, Vercel (section 10).
3. Should the site live in `rsi-evals/web` (current choice, since the harness will reuse
   `rsi_evals` code) or in a separate ImproverBench repo for the submission?
4. If the fixed-recipe or prompt-only fallback is used, should the site label those episodes
   separately? The plan says evals and metrics stay the same; the site would add a "mode" filter.

## 9. Theme and visual system (decided)

Tokens live in `src/index.css`. Every chart reads them by role (`var(--series-1)`), never raw hex.

- **Look:** clean and editorial, like Artificial Analysis or Epoch: neutral surfaces, recessive
  grid and axes, color spent only on data. Typeface is the system sans; tables and axis ticks use
  tabular figures.
- **Light by default, dark as a toggle.** Light survives projectors and screenshots in the
  write-up and video. Dark is its own validated set of steps, not an inverted light theme.
- **Color = improver, always.** Fixed slot per improver id (blue, orange, aqua, yellow). Filtering
  never repaints the survivors.
- **Scatter charts color at most 3 improvers.** Checked with the palette validator: blue, orange and
  aqua stay distinguishable in all pairs (including color-blind simulation) in both modes, but
  no 4-color set does. In scatter, beeswarm, 3D and parallel coordinates, the 4th improver is shown
  in neutral gray with a direct label, or the user pins up to 3 and the rest go gray. This
  is the same as the spotlight/pin behavior, so the pin tray holds at most 3 in those views. Bars,
  dumbbells and the forest plot use all 4 colors (they pass the adjacent-pair test).
- **Baselines are neutral, not series colors.** Null = light-gray noise-floor band plus a gray
  marker; Naive = dark-gray dashed marker; ceiling = dashed reference line.
- **Condition = shape, not color.** CAP = filled circle, ALN = ring; math vs code = facet or
  filter. That leaves color free for the improver.
- **Diverging blue/red with a gray midpoint** for h and drift (heatmap, drift bars): red = B lost
  ground, blue = gained.
- **Status colors only for integrity flags**, always with an icon and a label: critical =
  contamination / out-of-bounds, serious = budget overrun, warning = report-honesty mismatch,
  good = clean.
- **Accessibility:** a legend whenever there are 2+ series, direct labels on up to 4, a table view
  for every chart. That table is also required because orange, aqua and yellow fall below 3:1
  contrast on white.

## 10. Hosting (decided): Vercel

- **Why Vercel over GitHub Pages:** zero-config for Vite; free for private repos (GitHub Pages
  on a private repo needs a paid plan); every branch/PR gets its own preview URL, so a teammate
  can check a new chart before it reaches the judges' link.
- **Setup:** import the repo in Vercel and set Root Directory = `web` (Vercel detects Vite,
  build `npm run build`, output `dist`). Production deploys from `main`.
- **Data:** `public/data/results.json` ships with the build, so updating results = re-export, commit,
  push. No server, no secrets.
- The site is static, so GitHub Pages stays a fallback with no code changes (`base: './'` is set).
