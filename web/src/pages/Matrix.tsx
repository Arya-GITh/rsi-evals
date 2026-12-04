import type { PageCtx } from './context.ts'
import { ViewBar } from '../components/ViewBar.tsx'
import { DataTable } from '../components/DataTable.tsx'
import { HeadroomHeatmap } from '../charts/HeadroomHeatmap.tsx'

export function Matrix({ data, episodes, improvers }: PageCtx) {
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Matrix</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          The full grid: every improver on each of the 8 tasks (CAP or ALN, math or code focus, budget S or L).
        </p>
      </section>
      <ViewBar improvers={data.improvers} scatter={false} />
      <HeadroomHeatmap scope={episodes} improvers={improvers} allImprovers={data.improvers} />
      <DataTable episodes={episodes} improvers={data.improvers} />
    </div>
  )
}
