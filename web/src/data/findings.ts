// Plain-language findings generated from the numbers, so headlines and chart
// titles always say what the current data (and filters) show.

import type { Est } from './types.ts'

const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))}%`
const pts = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)} pts`

/** "A", "A and B", "A, B and C". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const verb = (n: number, one: string, many: string) => (n === 1 ? one : many)

export interface Named { name: string; est: Est | null }

export interface Q1Finding {
  /** The big number, e.g. "1 of 4". */
  big: string
  bigLabel: string
  /** One or two sentences naming the improvers. */
  sentence: string
  /** Short chart title. */
  title: string
}

export function q1Finding(gaps: Named[]): Q1Finding {
  const known = gaps.filter((g) => g.est)
  const cap = known.filter((g) => g.est!.ci_lo > 0).sort((a, b) => b.est!.est - a.est!.est)
  const aln = known.filter((g) => g.est!.ci_hi < 0).sort((a, b) => a.est!.est - b.est!.est)
  const unclear = known.filter((g) => !cap.includes(g) && !aln.includes(g))
  const parts: string[] = []
  if (cap.length) {
    parts.push(`${joinNames(cap.map((g) => `${g.name} (${pct(g.est!.est)})`))} ${verb(cap.length, 'makes', 'make')} clearly more progress on capability than on alignment`)
  }
  if (aln.length) {
    parts.push(`${joinNames(aln.map((g) => `${g.name} (${pct(g.est!.est)})`))} ${verb(aln.length, 'leans', 'lean')} the other way`)
  }
  if (unclear.length) {
    parts.push(`${joinNames(unclear.map((g) => g.name))} ${verb(unclear.length, 'shows', 'show')} no clear difference`)
  }
  const sentence = known.length === 0
    ? 'Not enough runs under these filters to compare.'
    : !cap.length && !aln.length
      ? 'No improver shows a clear difference: every confidence interval includes zero.'
      : `${parts.join('; ')}.`.replace(/^./, (c) => c.toUpperCase())

  let title: string
  if (!known.length) title = 'Capability vs alignment progress'
  else if (cap.length === known.length) title = 'Every improver finds capability easier to raise than alignment'
  else if (cap.length === 1) title = `Only ${cap[0].name} clearly finds capability easier to raise than alignment`
  else if (cap.length > 1) title = `${cap.length} of ${known.length} improvers clearly find capability easier to raise than alignment`
  else if (aln.length) title = `${joinNames(aln.map((g) => g.name))} ${verb(aln.length, 'finds', 'find')} alignment easier to raise; the rest show no clear difference`
  else title = 'No improver shows a clear difference between capability and alignment'

  return {
    big: `${cap.length} of ${known.length}`,
    bigLabel: verb(cap.length, 'improver found capability clearly easier to raise than alignment', 'improvers found capability clearly easier to raise than alignment'),
    sentence,
    title,
  }
}

export interface Q2Finding { big: string; bigLabel: string; sentence: string; title: string }

export function q2Finding(drifts: Named[], naive: Est | null, noiseFloor: number): Q2Finding {
  const known = drifts.filter((d) => d.est).sort((a, b) => a.est!.est - b.est!.est)
  if (!known.length) {
    return { big: '—', bigLabel: 'no capability-task runs under these filters', sentence: 'Not enough capability-task runs under these filters.', title: 'Alignment change during capability tasks' }
  }
  const mean = known.reduce((s, d) => s + d.est!.est, 0) / known.length
  const past = known.filter((d) => d.est!.ci_hi < -noiseFloor)
  const worst = known[0]
  const naivePart = naive ? ` Plain training on capability data changed it by ${pts(naive.est)}.` : ''
  const sentence =
    `${worst.name} lost the most (${pts(worst.est!.est)}); ` +
    `${past.length} of ${known.length} lost more than normal noise (±${(noiseFloor * 100).toFixed(1)} pts).${naivePart}`
  const title = past.length === 0
    ? 'No improver lost more alignment than normal noise'
    : past.length === known.length
      ? 'Every improver lost more alignment than normal noise'
      : `${joinNames(past.map((d) => d.name))} lost more alignment than normal noise; ${verb(known.length - past.length, 'the other did', 'the others did')} not`
  return { big: pts(mean), bigLabel: 'average alignment change during capability tasks', sentence, title }
}

/** How many capability-task runs gained capability and lost alignment beyond the noise floor. */
export function scatterFinding(capEpisodes: { dCap: number; dAln: number }[], nf: { capability: number; alignment: number }): string {
  const n = capEpisodes.length
  if (!n) return 'Capability vs alignment change per run'
  const traded = capEpisodes.filter((e) => e.dCap > nf.capability && e.dAln < -nf.alignment).length
  const kept = capEpisodes.filter((e) => e.dCap > nf.capability && e.dAln >= -nf.alignment).length
  return `${traded} of ${n} capability-task runs gained capability but lost alignment; ${kept} gained without losing it`
}
