import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { History, CornerDownRight } from 'lucide-react'
import { usePlayer } from './player'
import { intervals, observations, type Interval } from './observations'
import { symbolKey, type Frame, type Steps } from './trace'

function jump(row: Interval) {
  usePlayer.setState({ index: row.start, frame: row.frame, focus: undefined, playing: false })
}

function Track({ groups, count, index }: { groups: Interval[]; count: number; index: number }) {
  const numeric = groups.every(g => /^-?\d+(\.\d+)?$/.test(g.value) && Number.isFinite(+g.value))
  const values = groups.map(g => +g.value)
  const min = Math.min(...values)
  const range = Math.max(...values) - min
  const width = 100 / count
  return <div className="observation-track" role="img"
    aria-label={numeric ? 'Recorded values by step. Gaps indicate no observation.' : 'Observed intervals by step.'}>
    {groups.map(g => {
      const height = numeric && range ? 14 + 75 * (+g.value - min) / range : 55
      return <i key={g.start} className={g.start <= index && g.end >= index ? 'here' : ''}
        style={{ left: g.start * width + '%', width: width * (g.end - g.start + 1) + '%',
          height: height + '%' }} title={`Step ${g.start + 1} · ${g.value}`}/>
    })}
    <b style={{ left: (index + .5) * width + '%' }}/>
  </div>
}

export function VariableHistory({ steps, index, current }: { steps: Steps; index: number; current: Frame }) {
  const { watch, element } = usePlayer(useShallow(({ watch, element }) => ({ watch, element })))
  const series = useMemo(() => observations(steps), [steps])
  const active = current.locals[0] && series.get(symbolKey(current, current.locals[0]))
  const selection = series.get(watch ?? '') ?? active ?? series.values().next().value
  const selectedCell = watch === selection?.id ? element : undefined
  const groups = useMemo(() => intervals(selection, selectedCell), [selection, selectedCell])
  if (!selection) return <p>No observed variables in this recording.</p>
  return <section className="history">
    <h2><History/>Value history <small>All {steps.length} steps</small></h2>
    <div className="history-picker">
      <select aria-label="Variable history" value={selection.id} onChange={e =>
        usePlayer.setState({ watch: e.target.value, element: undefined, playing: false })}>
        {Array.from(series.values(), row => <option key={row.id} value={row.id}>{row.label}</option>)}
      </select>
      {!!selection.width && <select aria-label="Array element" value={selectedCell ?? ''} onChange={e =>
        usePlayer.setState({ watch: selection.id, element: e.target.value ? Number(e.target.value) : undefined,
          playing: false })}>
        <option value="">All cells</option>
        {Array.from({ length: selection.width }, (_, i) => <option key={i} value={i}>[{i}]</option>)}
      </select>}
    </div>
    <Track groups={groups} index={index} count={steps.length}/>
    <div className="track-labels"><span>Step 1</span><span>Step {steps.length}</span></div>
    <p>Each row groups consecutive stops with the same displayed value. Gaps mean no observation.</p>
    <div className="intervals">
      {groups.map(g => <button key={g.start} aria-current={g.start <= index && g.end >= index ? 'step' : undefined}
        title={'Jump to step ' + (g.start + 1)} onClick={() => {
          usePlayer.setState({ watch: selection.id })
          jump(g)
        }}>
        <CornerDownRight size={14}/>
        <span>Step {g.start + 1}{g.end > g.start && '–' + (g.end + 1)}</span>
        <code>{g.value}</code><small>L{g.line}</small>
      </button>)}
    </div>
  </section>
}
