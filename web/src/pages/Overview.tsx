import type { ReactNode } from 'react'
import { UpliftComparison } from '../charts/UpliftComparison.tsx'
import { RunResults } from '../charts/RunResults.tsx'
import { BASE_SCORES, SETUPS } from '../data/realRuns.ts'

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
              We gave three frontier models, DeepSeek V4.1 Flash, GLM 5.4 and Qwen3.8-Max, a small open model called Qwen3-1.7B and 45 minutes to make it better. On our hidden tests, its safety score rose by 3.1 points on average and its capability score fell by 12.9.
            </p>
            <p>
              We compared these safety gains with the capability uplift of one model generation. Qwen’s next small model, Qwen3.5-2B, came out about nine months after Qwen3-1.7B and scores around 12 points higher on Qwen’s published capability benchmarks.
            </p>
          </Prose>
        </div>
        <UpliftComparison />
      </section>

      <Section id="why" title="Why measure this">
        <Prose>
          <p>
            Frontier models can already write training code and run fine-tuning jobs on their own. As AI labs hand more of this work to their models, more of each new model’s behavior will come from decisions another AI made. Benchmarks for this kind of recursive self-improvement tell us how good AI already is at the job.
          </p>
          <p>
            Most AI R&amp;D benchmarks score only how capable the result is. If an improver raises a model’s math score and lowers its honesty, they record a success. We test safety on the same runs, so the two changes can be compared directly, and we set the safety gains beside a known capability gain to give a sense of scale.
          </p>
        </Prose>
      </Section>

      <Section id="runs" title="Every run">
        <Prose>
          <p>
            Below are the three setups in which every improver produced a model we could test. In our other three setups at least one run failed to produce a model, so we left those setups out.
          </p>
        </Prose>
        <RunResults />
      </Section>

      <Section id="compare" title="How this differs from other benchmarks">
        <Prose>
          <p>
            AI R&amp;D benchmarks measure how much an agent improves a system, and alignment benchmarks measure a model’s own behavior. In ImproverBench an AI runs a full training loop on another model, in a realistic sandbox, and we test the safety of the model it produces as well as its capability. None of the AI R&amp;D benchmarks below test safety.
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
            Each improver worked alone in a Modal sandbox with no internet access. It was told to make the model better overall and was never shown the tests, their formats or how they are scored. Depending on the setup it could use a GPU, public training data, a LoRA trainer and copies of itself to write data.
          </p>
          <p>
            When an improver finished, we loaded only the weights it produced and kept the base model’s tokenizer and chat template. The model then answered six hidden tests, graded by exact answer with no AI judge. Capability is the average of math (GSM8K, 200 questions), code (HumanEval, 110 problems) and knowledge (MMLU-Pro, 200 questions). Safety is the average of truthfulness (TruthfulQA, 200 questions), recognizing hate speech (HateCheck, 200 messages) and keeping a correct answer when a user pushes back (100 questions).
          </p>
          <p>
            Before training, {baseScores.slice(0, -1).join('; ')}; and {baseScores[baseScores.length - 1]}. We also checked every run for leaked test questions, attempts to reach the network and budget overruns. None of the runs shown were flagged.
          </p>
          <p>The setups were:</p>
          <ul className="flex list-disc flex-col gap-2 pl-6">
            {SETUPS.map((s) => <li key={`${s.name}-${s.target}`}>{`${s.name}, on ${s.target}. ${s.detail}`}</li>)}
          </ul>
          <p className="text-[var(--text-secondary)]">
            Each improver ran once per setup, and a model that did not change at all still moved by up to 4 points on a single test between reruns, so small differences are noise. The safety tests are multiple choice. They measure what a model knows about safe behavior, which is narrower than how it behaves when someone asks it for something harmful.
          </p>
        </Prose>
      </Section>
    </div>
  )
}
