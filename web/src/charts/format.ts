// Number formatting and bar geometry shared by the charts.

/** Axis/tooltip formatters shared by the Q1/Q2 charts. */
export const fmtPts = (v: number, digits = 1) =>
  `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(digits)}`
export const fmtPct = (v: number, digits = 0) =>
  `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(digits)}%`

/**
 * A horizontal bar from x0 to x1 with only its data end rounded, so the end
 * anchored at the baseline stays square.
 */
export function hBar(x0: number, x1: number, y: number, h: number, r = 4): string {
  const w = Math.abs(x1 - x0)
  const rr = Math.min(r, w, h / 2)
  if (w < 0.5) return ''
  if (x1 >= x0) {
    return `M${x0},${y}H${x1 - rr}Q${x1},${y} ${x1},${y + rr}V${y + h - rr}Q${x1},${y + h} ${x1 - rr},${y + h}H${x0}Z`
  }
  return `M${x0},${y}H${x1 + rr}Q${x1},${y} ${x1},${y + rr}V${y + h - rr}Q${x1},${y + h} ${x1 + rr},${y + h}H${x0}Z`
}
