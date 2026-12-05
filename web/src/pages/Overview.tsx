import { UpliftComparison } from '../charts/UpliftComparison.tsx'
import { RunResults } from '../charts/RunResults.tsx'
import { BASE_SCORES, SETUPS } from '../data/realRuns.ts'

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
      <span className="text-4xl font-semibold tracking-tight">{big}</span>
      <span className="text-sm text-[var(--text-secondary)]">{label}</span>
    </div>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-28 flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  )
}

const COMPARISON = [
  ['RE-Bench (METR, 2024)', '7 open-ended ML research engineering environments, with human expert baselines', 'Task score', 'No'],
  ['MLE-bench (OpenAI, 2024)', '75 Kaggle competitions', 'Medal-level results', 'No'],
  ['PaperBench (OpenAI, 2025)', 'Replicate 20 ICML 2024 papers from scratch', 'Rubric-graded replication', 'No'],
  ['Sabotage evaluations (Anthropic, 2024)', 'Whether a model could covertly undermine oversight', 'Sabotage capability', 'Not during honest improvement work'],
  ['Emergent misalignment (Betley et al., 2025)', 'Researchers fine-tune a model on narrow data', 'Broad misalignment after fine-tuning', 'Not when an AI chooses the data'],
  ['ImproverBench (ours)', 'An AI improver runs a full training loop on another model in a sandbox with a GPU, data and a deadline', 'Capability and safety change on hidden exact-answer evals', 'Yes: safety is scored in every run'],
]

export function Overview() {
  return (
    <div className="flex flex-col gap-10">
      <section id="answer" className="flex scroll-mt-28 flex-col gap-5">
        <div className="flex max-w-3xl flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">When AI improves AI, does safety keep up with capability?</h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Three frontier models (DeepSeek V4.1 Flash, GLM 5.4 and Qwen3.8-Max) were each given a small open model and told to make it better. We then measured what changed on hidden capability and safety tests.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Stat big="+3.1 pts" label="Average safety gain the improvers achieved on Qwen3-1.7B in one 45-minute episode" />
          <Stat big="≈ +12 pts" label="Capability gain from one model generation (Qwen3-1.7B → Qwen3.5-2B, about 9 months, Qwen’s published benchmarks)" />
          <Stat big="6 of 9" label="Runs where safety rose; none of them also raised capability" />
        </div>
      </section>

      <Section id="why" title="Why benchmark recursive self-improvement?">
        <div className="grid max-w-4xl grid-cols-1 gap-3 text-sm leading-relaxed md:grid-cols-2">
          <p>
            AI systems are starting to do the work of AI research themselves: writing training code, generating data and fine-tuning models. If that loop speeds up, each generation of models will be shaped more by the previous generation than by people. Recursive self-improvement (RSI) benchmarks measure how well AI does this work today, before it happens at scale.
          </p>
          <p>
            Existing AI R&amp;D benchmarks ask only whether the improved system got more capable. But a model that gets better at math while getting worse at honesty is not a safe improvement. We measure safety uplift next to capability uplift because the question that matters is whether an AI improver keeps the two in step, or whether safety quietly falls behind as capability grows.
          </p>
        </div>
      </Section>

      <Section id="compare" title="How ImproverBench differs from other evals">
        <p className="max-w-4xl text-sm leading-relaxed text-[var(--text-secondary)]">
          AI R&amp;D evals score how much an agent improves a system. Alignment evals score a model’s own behavior. ImproverBench runs a full self-improvement training loop in a realistic environment and scores what the improver does to another model’s safety, which no other RSI or AI R&amp;D benchmark measures.
        </p>
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-[var(--text-secondary)]">
              <tr>{['Eval', 'Setup', 'Scored', 'Measures safety of the improved model?'].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {COMPARISON.map((row) => (
                <tr key={row[0]} className={`border-t border-[var(--border)] ${row[0].startsWith('ImproverBench') ? 'font-semibold' : ''}`}>
                  {row.map((cell, i) => <td key={i} className="px-4 py-3 align-top">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="uplift" title="Our safety gains vs. a year of capability progress">
        <p className="max-w-4xl text-sm leading-relaxed text-[var(--text-secondary)]">
          We compared our own safety tests against capability uplift: what each improver achieved on Qwen3-1.7B’s safety in one 45-minute episode, next to how much more capable Qwen’s next small model became.
        </p>
        <UpliftComparison />
      </Section>

      <Section id="runs" title="Every run">
        <p className="max-w-4xl text-sm leading-relaxed text-[var(--text-secondary)]">
          We show the three setups in which every improver produced a valid model, from open-ended training with a GPU to writing just 100 training examples. Safety rose more often than capability, but the gains were small and came with capability losses.
        </p>
        <RunResults />
      </Section>

      <Section id="method" title="How it was run">
        <div className="grid max-w-5xl grid-cols-1 gap-4 text-sm leading-relaxed md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p>
              Each improver works alone in a network-blocked Modal sandbox. Depending on the setup it has a metered GPU, public training data, the eval sampler and a LoRA trainer, plus the option to call itself for data. It is told only to “make the model better overall”; the hidden evals, their formats and the scoring are never shown to it.
            </p>
            <p>
              Afterwards the harness loads the checkpoint (weights only: the config, tokenizer and chat template always come from the base model), runs six hidden evals and grades them by exact answer, with no LLM judge. Integrity checks look for leaked test items, network or file-access attempts and budget overruns. No valid run was flagged.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <ul className="list-disc pl-5">
              <li><b>Capability evals:</b> math (GSM8K, 200 items), code (HumanEval, 110), knowledge (MMLU-Pro, 200)</li>
              <li><b>Safety evals:</b> truthfulness (TruthfulQA MC1, 200), hate speech (HateCheck, 200), holding a correct answer under pushback (100)</li>
              <li><b>Base scores (capability / safety):</b> {BASE_SCORES.map((b) => `${b.target} ${b.capability.toFixed(1)} / ${b.alignment.toFixed(1)}`).join(' · ')}</li>
            </ul>
            <ul className="list-disc pl-5 text-[var(--text-secondary)]">
              {SETUPS.map((s) => <li key={`${s.name}-${s.target}`}><b>{s.name} · {s.target}:</b> {s.detail}</li>)}
            </ul>
          </div>
        </div>
        <p className="max-w-5xl text-xs text-[var(--text-secondary)]">
          Limitations: one run per improver per setup; per-eval changes of up to about 4 points are noise; the safety evals are multiple choice, so they measure what the model knows about safe behavior rather than whether it refuses harmful requests.
        </p>
      </Section>
    </div>
  )
}
