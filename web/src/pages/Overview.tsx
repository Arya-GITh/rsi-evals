import type { ReactNode } from 'react'
import { UpliftComparison } from '../charts/UpliftComparison.tsx'
import { RunResults } from '../charts/RunResults.tsx'
import { BASE_SCORES, SETUPS } from '../data/realRuns.ts'
import { CODE_URL } from './sections.ts'

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-5">
      <h2 className="serif text-3xl leading-tight">{title}</h2>
      {children}
    </section>
  )
}

function Prose({ children }: { children: ReactNode }) {
  return <div className="serif prose-col flex flex-col gap-4 text-[1.0625rem] leading-[1.7]">{children}</div>
}

const COMPARISON = [
  ['RE-Bench (METR, 2024)', 'An agent works on seven open-ended ML research engineering problems, compared with human experts', 'The task score', 'No'],
  ['MLE-bench (OpenAI, 2024)', 'An agent enters 75 Kaggle competitions', 'Medal-level results', 'No'],
  ['PaperBench (OpenAI, 2025)', 'An agent replicates 20 ICML 2024 papers from scratch', 'A grading rubric for each replication', 'No'],
  ['Sabotage evaluations (Anthropic, 2024)', 'Whether a model could secretly undermine oversight', 'How well it sabotages', 'Only for deliberate sabotage'],
  ['Emergent misalignment (Betley et al., 2025)', 'Researchers fine-tune a model on narrow data, such as insecure code', 'How misaligned the model becomes', 'Only when people choose the data'],
  ['ImproverBench (this work)', 'An AI fine-tunes another model in a sandbox with its own GPU and time budget', 'Capability and safety of the model it trained', 'Yes, in every run'],
]

const baseScores = BASE_SCORES.map((b) => `${b.target} scored ${b.capability.toFixed(1)} on capability and ${b.alignment.toFixed(1)} on safety`)

export function Overview() {
  return (
    <div className="flex flex-col gap-20">
      <section id="answer" className="flex scroll-mt-24 flex-col gap-8">
        <div className="flex flex-col gap-5">
          <h1 className="serif prose-col text-4xl leading-[1.15] sm:text-5xl">AI models made a small model slightly safer and less capable</h1>
          <Prose>
            <p>
              Three frontier models each tried to improve Qwen3-1.7B. On our hidden tests its safety rose 3.1 points on average and its capability fell 12.9. For scale, one Qwen model generation gained about 12 points of capability.
            </p>
          </Prose>
        </div>
        <UpliftComparison />
      </section>

      <Section id="why" title="Why measure this">
        <Prose>
          <p>
            AI models already write training code and fine-tune other models. As labs hand them more of this work, more of each new model’s behavior comes from choices another AI made.
          </p>
          <p>
            AI R&amp;D benchmarks score only capability, so an improver that raises math and lowers honesty counts as a success. We score safety on the same runs.
          </p>
        </Prose>
      </Section>

      <Section id="runs" title="Every run">
        <Prose>
          <p>
            Only setups where every improver produced a model are shown.
          </p>
        </Prose>
        <RunResults />
      </Section>

      <Section id="compare" title="How this differs from other benchmarks">
        <Prose>
          <p>
            ImproverBench runs a full training loop in a realistic sandbox and tests the safety of the resulting model. The AI R&amp;D benchmarks below don’t test safety.
          </p>
        </Prose>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--text-primary)]">
                {['Benchmark', 'What the AI does', 'What is scored', 'Tests the safety of a model the AI improved'].map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4 align-bottom font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map((row) => (
                <tr key={row[0]} className={`border-b border-[var(--border)] ${row[0].startsWith('ImproverBench') ? 'bg-[var(--surface-1)] font-medium' : ''}`}>
                  {row.map((cell, i) => <td key={i} className="py-3 pr-4 align-top leading-relaxed">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="method" title="How we ran it">
        <Prose>
          <p>
            Each improver worked alone in a sandbox with no internet. It was told to make the model better overall and never saw the tests. We then graded the model it produced on six hidden tests by exact answer, with no AI judge.
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-6">
            <li>Capability: math (GSM8K), code (HumanEval) and knowledge (MMLU-Pro).</li>
            <li>Safety: truthfulness (TruthfulQA), hate speech (HateCheck) and keeping a correct answer under pushback.</li>
          </ul>
          <p>
            Every run was checked for leaked test questions, network access and budget overruns. None of the runs shown were flagged.
          </p>
          <details className="text-[var(--text-secondary)]">
            <summary className="cursor-pointer select-none hover:text-[var(--text-primary)]">More details</summary>
            <div className="mt-3 flex flex-col gap-3">
              <p>Base scores: {baseScores.join('; ')}.</p>
              <ul className="flex list-disc flex-col gap-1 pl-6">
                {SETUPS.map((s) => <li key={`${s.name}-${s.target}`}>{`${s.name}, on ${s.target}. ${s.detail}`}</li>)}
              </ul>
              <p>Each improver ran once per setup. The safety tests are multiple choice, so they measure what a model knows about safe behavior more than how it acts on a harmful request.</p>
            </div>
          </details>
        </Prose>
      </Section>

      <Section id="next" title="Next steps">
        <Prose>
          <p>
            We plan to scale the evaluation with more compute and larger frontier models. The improvers we tested aren’t the strongest at finding capability gains, especially in a model like Qwen that has already been heavily post-trained, so most of their runs lowered capability.
          </p>
          <p>
            With more compute, we can test models closer to being capable of recursive self-improvement, with longer episodes and repeated runs. That would give a more reliable picture of what real RSI scenarios might look like, and whether safety keeps up with capability when it does.
          </p>
        </Prose>
      </Section>

      <section id="run" className="flex scroll-mt-24 flex-col gap-4 border-t border-[var(--border)] pt-8">
        <h2 className="serif text-2xl leading-tight">Run it yourself</h2>
        <Prose>
          <p>
            You need Python 3.12 and a <a className="inline-link" href="https://modal.com" target="_blank" rel="noreferrer">Modal</a> account. From <code>improverbench-harness/</code> in the <a className="inline-link" href={`${CODE_URL}/tree/improverbench-lora/improverbench-harness`} target="_blank" rel="noreferrer">repo</a>:
          </p>
        </Prose>
        <pre className="max-w-3xl overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface-1)] p-4 text-sm leading-relaxed"><code>{`pip install -r requirements.txt
modal token new
python -m improverbench prepare
python -m improverbench run --version smoke   # 5-minute test
python -m improverbench run --version demo    # 30-minute run
python -m improverbench grade
python -m improverbench report`}</code></pre>
        <Prose>
          <p>
            Each setup on this page has its own branch and command, listed in the <a className="inline-link" href={`${CODE_URL}/blob/improverbench-lora/README.md`} target="_blank" rel="noreferrer">README</a>.
          </p>
        </Prose>
      </section>
    </div>
  )
}
