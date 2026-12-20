import { memo, useRef, useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ArrowRight, Braces, Cpu, History, ListTree, LoaderCircle, ScanLine } from 'lucide-react'
import { Calls } from './Calls'
import { Arrays } from './Arrays'
import { Memory } from './Memory'
import { VariableHistory } from './VariableHistory'
import { VariableTrend } from './VariableTrend'
import { observations, type Series } from './observations'
import { usePlayer } from './player'
import { compare, display, resolveTarget, symbolKey, typeName, type Frame, type Steps } from './trace'
import './inspector.css'

type RowProps = {
  name: string; type: string; fullType: string; value: string; previous?: string; added: boolean
  series?: Series; count: number
  watch: string; target?: string; parameter?: boolean; unavailable: boolean
}

// Use primitive props so scrubbing a trace doesn't redraw every unchanged row.
const ScalarRow = memo(function ScalarRow(props: RowProps) {
  const { name, value, previous, added, type, fullType, watch, target, parameter, unavailable } = props
  const changed = previous !== undefined && previous !== value
  return <tr>
    <td><button title={'Show history of ' + name}
      onClick={() => usePlayer.setState({ watch, element: undefined, panel: 'history', playing: false })}>
      {name}<History size={13}/></button>{parameter && <small>arg</small>}</td>
    <td title={fullType}>{type}</td>
    <VariableTrend series={props.series} count={props.count}/>
    <td className={changed || added ? 'changed' : unavailable ? 'muted' : ''}>
      <span className="value">
        {changed && <><del>{previous}</del><ArrowRight size={13}/></>}
        {target ? <button className="link" title={value + ' · Show memory'}
          onClick={() => usePlayer.setState({ panel: 'memory', playing: false })}>
          <ArrowRight size={13}/>{target}</button> : value}
        {added && <span className="new">New</span>}
      </span>
    </td>
  </tr>
})

function Variables({ steps, index, stack, current, prior }: {
  steps: Steps; index: number; stack: Frame[]; current: Frame; prior?: Frame
}) {
  const series = useMemo(() => observations(steps), [steps])
  const arrays = current.locals.filter(item => 'elements' in item)
  const scalars = current.locals.filter(item => !('elements' in item))
  const delta = compare(current, prior)
  return <>
    {arrays.map((item, i) => {
      const { previous } = delta(item)
      return <Arrays key={symbolKey(current, item) + i} current={current} item={item} stack={stack}
        previous={previous && 'elements' in previous ? previous : undefined}/>
    })}
    <section className="variables">
      <h2><Braces/>Variables <small>{scalars.length}</small></h2>
      {scalars.length ? <div className="var-table"><table>
        <thead><tr><th>Name</th><th>Type</th><th className="trend">All steps</th><th>Value</th></tr></thead>
        <tbody>{scalars.map((item, i) => {
          const { previous, added } = delta(item)
          const match = resolveTarget(stack, item.link?.target)
          const key = symbolKey(current, item)
          return <ScalarRow key={i} count={steps.length} series={series.get(key)} name={item.name} type={typeName(item)} fullType={item.type}
            added={added} value={display(item)} watch={key} parameter={item.argument}
            previous={previous && 'value' in previous && 'value' in item ? display(previous) : undefined}
            unavailable={'status' in item} target={match?.name}/>
        })}</tbody>
      </table>
      <div className="trend-cursor"><i style={{ left: (index + .5) / steps.length * 100 + '%' }}/></div>
      </div> : <p>{arrays.length ? 'No scalar values at this stop.' : 'No visible locals at this stop.'}</p>}
    </section>
  </>
}

const panels = [['inspect', 'Inspector', ListTree], ['memory', 'Memory', Cpu], ['history', 'History', History]] as const

export function Inspector() {
  const { result, index, frame, panel, busy, error } = usePlayer(
    useShallow(({ result, index, frame, panel, busy, error }) => ({ result, index, frame, panel, busy, error })))
  const stack = result?.steps[index]?.frames ?? []
  const current = stack[frame]
  const prior = result?.steps[index - 1]?.frames.find(f => f.callId === current?.callId)
  const pane = useRef<HTMLDivElement>(null)
  useEffect(() => { if (pane.current) pane.current.scrollTop = 0 }, [panel, result])
  return <aside aria-label="Trace inspector">
    <nav className="views" aria-label="Inspection views">
      {panels.map(([id, label, Icon]) =>
        <button key={id} aria-pressed={panel === id}
          onClick={() => usePlayer.setState({ panel: id })}><Icon/>{label}</button>)}
    </nav>
    <div className="details" ref={pane}>
      {!current || !result ? <div className="empty">
        {busy ? <LoaderCircle className="spin"/> : <ScanLine/>}
        <h2>{busy ? 'Recording execution' : error || result?.status === 'compile-error' ?
          'Check the diagnostics' : 'No recording yet'}</h2>
        <p>{busy ? 'Compiling and stepping through your program locally.' :
          'Run a program to inspect its variables and calls.'}</p>
      </div> : panel === 'memory' ? <Memory stack={stack} current={current}/> :
        panel === 'history' ? <VariableHistory steps={result.steps} index={index} current={current}/> :
          <Variables steps={result.steps} index={index} current={current} stack={stack} prior={prior}/>}
    </div>
    <Calls steps={result?.steps} index={index} frame={frame}/>
  </aside>
}
