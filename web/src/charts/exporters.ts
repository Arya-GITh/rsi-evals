// Download helpers for the chart toolbar: CSV of the chart's table, and a PNG
// of its SVG with every CSS variable resolved so the file looks like the page.

export interface TableData {
  columns: string[]
  rows: (string | number)[][]
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function toCsv(t: TableData): string {
  const cell = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [t.columns, ...t.rows].map((r) => r.map(cell).join(',')).join('\n') + '\n'
}

export function downloadCsv(t: TableData, filename: string) {
  download(new Blob([toCsv(t)], { type: 'text/csv' }), `${filename}.csv`)
}

const STYLE_PROPS = [
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'fill-opacity',
  'font-size', 'font-family', 'font-weight', 'paint-order', 'visibility',
]

/** Copy computed styles onto a clone so it renders the same outside the page. */
function inlineStyles(src: Element, dst: Element) {
  const cs = getComputedStyle(src)
  const style = STYLE_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';')
  dst.setAttribute('style', style)
  dst.removeAttribute('class')
  for (let i = 0; i < src.children.length; i++) inlineStyles(src.children[i], dst.children[i])
}

export async function downloadSvgPng(svg: SVGSVGElement, filename: string, title: string) {
  const { width, height } = svg.getBoundingClientRect()
  const clone = svg.cloneNode(true) as SVGSVGElement
  inlineStyles(svg, clone)
  const pad = 20, titleH = 30, scale = 2
  const W = Math.ceil(width + pad * 2), H = Math.ceil(height + pad * 2 + titleH)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  const data = new XMLSerializer().serializeToString(clone)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`
  await img.decode()

  const root = getComputedStyle(document.documentElement)
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.fillStyle = root.getPropertyValue('--surface-1').trim() || '#fff'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = root.getPropertyValue('--text-primary').trim() || '#191919'
  ctx.font = `600 14px ${root.getPropertyValue('--font-sans') || 'system-ui'}`
  ctx.fillText(title, pad, pad + 12)
  ctx.drawImage(img, pad, pad + titleH, width, height)
  canvas.toBlob((b) => b && download(b, `${filename}.png`), 'image/png')
}
