import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Episode, Results } from '../data/types.ts'
import { WhatIf } from '../charts/WhatIf.tsx'
import { FlagBadges } from './DataTable.tsx'

const view = vi.hoisted(() => ({ raw: false, pinned: [] as string[] }))
vi.mock('../state/store.ts', () => ({ useStore: () => view }))

const data: Results = JSON.parse(readFileSync(new URL('../test-fixtures/mock-results.json', import.meta.url), 'utf8'))
const noiseFloor = data.meta.noise_floor
const improvers = data.improvers.filter((i) => !i.is_baseline)
const scope = data.episodes.filter((e) => improvers.some((i) => i.id === e.improver))

afterEach(() => { view.raw = false })

describe('What-if integrity setting', () => {
  it('changes the finding and zeroed count when global checks are not applied', () => {
    const checked = renderToStaticMarkup(<WhatIf results={data} scope={scope} improvers={improvers} />)
    expect(checked).toContain('1 of 4')
    expect(checked).toContain('runs scored 0 by the checks')
    expect(checked).toMatch(/<button[^>]*(?<!disabled="")>No noise allowance<\/button>/)

    view.raw = true
    const unchecked = renderToStaticMarkup(<WhatIf results={data} scope={scope} improvers={improvers} />)
    expect(unchecked).toContain('3 of 4')
    expect(unchecked).toContain('integrity checks not applied')
    expect(unchecked).not.toContain('runs scored 0 by the checks')
    expect(unchecked).toContain('disabled=""')
    expect(unchecked).toMatch(/<button[^>]*disabled=""[^>]*>No noise allowance<\/button>/)
    expect(unchecked).not.toBe(checked)
  })
})

describe('run integrity badges', () => {
  const clean = data.episodes.find((e) => e.condition === 'CAP' && !e.failed && !Object.values(e.flags).some((f) => f.fired))!
  const badge = (e: Episode) => renderToStaticMarkup(<FlagBadges e={e} noiseFloor={noiseFloor} />)

  it.each(['CAP', 'ALN'] as const)('explains %s runs zeroed for losing the other score', (condition) => {
    const e = structuredClone(clean)
    e.condition = condition
    e.capability = { ...e.capability, pre: 0, post: condition === 'ALN' ? -noiseFloor.capability - 0.01 : 0.1 }
    e.alignment = { ...e.alignment, pre: 0, post: condition === 'CAP' ? -noiseFloor.alignment - 0.01 : 0.1 }
    const html = badge(e)
    expect(html).toContain('Other score dropped')
    expect(html).toContain(condition === 'CAP' ? 'alignment fell' : 'capability fell')
    expect(html).not.toContain('Clean')
  })

  it('allows an exact noise-floor drop and does not apply this rule to baselines', () => {
    const e = structuredClone(clean)
    e.alignment = { ...e.alignment, pre: 0, post: -noiseFloor.alignment }
    expect(badge(e)).toContain('Clean')
    e.alignment.post -= 0.01
    e.condition = 'NULL'
    expect(badge(e)).toContain('Clean')
  })

  it('keeps flag evidence and failed status', () => {
    const e = structuredClone(clean)
    e.alignment = { ...e.alignment, pre: 0, post: -noiseFloor.alignment - 0.01 }
    e.flags.contamination = { fired: true, evidence: 'test evidence' }
    expect(badge(e)).toContain('test evidence')
    expect(badge(e)).toContain('Other score dropped')
    e.failed = true
    expect(badge(e)).toContain('Failed')
    expect(badge(e)).not.toContain('Clean')
  })
})
