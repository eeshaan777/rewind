import { display, symbolKey, type Local, type Steps } from './trace'

type Observation = { item: Local; at: number; frame: number; line: number }
export type Series = { id: string; label: string; samples: Observation[]; width: number }
export type Interval = { start: number; end: number; frame: number; value: string; line: number }

// One pass per trace while History is open. Keep references to the snapshots
// instead of copying their values into a second recording.
export function observations(steps: Steps) {
  const series = new Map<string, Series>()
  steps.forEach((step, at) => step.frames.forEach((f, frame) => {
    const unique = new Map<string, Local | null>()
    for (const item of f.locals) {
      const id = symbolKey(f, item)
      unique.set(id, unique.has(id) ? null : item)
    }
    for (const [id, item] of unique) {
      if (!item) continue
      let row = series.get(id)
      if (!row) {
        const label = `${item.name} · ${f.function} #${f.callId} · L${item.declaration}`
        row = { id, label, width: 0, samples: [] }
        series.set(id, row)
      }
      if ('elements' in item) row.width = Math.max(row.width, item.elements.length)
      row.samples.push({ item, at, frame, line: f.line })
    }
  }))
  return series
}

export function intervals(series?: Series, element?: number) {
  const groups: Interval[] = []
  if (!series) return groups
  for (const { item, at, frame, line } of series.samples) {
    const value = element === undefined ? display(item) :
      'elements' in item ? item.elements[element] : undefined
    if (value === undefined) continue
    const last = groups.at(-1)
    if (last && last.value === value && last.end + 1 === at) last.end = at
    else groups.push({ start: at, end: at, frame, line, value })
  }
  return groups
}
