import { useShallow } from 'zustand/react/shallow'
import { useEffect, useMemo, useState } from 'react'
import { SkipBack, SkipForward, Play, Pause, ChevronLeft, ChevronRight, Gauge, ChevronDown,
  ArrowUpFromDot, CornerRightDown, BookmarkCheck } from 'lucide-react'
import { usePlayer } from './player'
import { advanceTo, type Steps } from './trace'
import { nextMarker, useShortcuts } from './shortcuts'
import './playback.css'

function Timeline({ steps, index, marks }: { steps: Steps; index: number; marks: number[] }) {
  const seek = usePlayer(s => s.seek)
  const [hover, setHover] = useState<number>()
  const count = steps.length
  const last = count - 1
  const position = (i: number) => (last > 0 ? 100 * i / last : 0) + '%'
  const dots = useMemo(() => {
    if (last < 1) return []
    return steps.flatMap((s, i) => {
      const marked = marks.includes(s.frames[0].line)
      return marked || count <= 60 ? [{ i, marked }] : []
    })
  }, [steps, last, marks, count])
  const preview = hover !== undefined && steps[hover]?.frames[0]
  return <div className="timeline">
    <div className="track"><div style={{ width: position(index) }}/></div>
    {dots.map(({ i, marked }) => <i key={i} style={{ left: position(i) }}
      className={(i <= index ? 'passed' : '') + (marked ? ' marked' : '')}/>)}
    {hover !== undefined && preview && <div className="preview" style={{ left: position(hover) }}>
      Step {hover + 1}<span>{preview.function}() · L{preview.line}</span>
    </div>}
    <input aria-label="Trace step" type="range" min={1} max={Math.max(count, 1)}
      value={index + 1} disabled={count < 2} aria-valuetext={count ? `Step ${index + 1} of ${count}` : 'No steps'}
      onPointerDown={() => usePlayer.setState({ playing: false })}
      onPointerMove={e => {
        const bounds = e.currentTarget.getBoundingClientRect()
        const fraction = (e.clientX - bounds.left - 8) / (bounds.width - 16)
        setHover(Math.round(Math.max(0, Math.min(1, fraction)) * last))
      }}
      onPointerLeave={() => setHover(undefined)}
      onChange={e => seek(+e.target.value - 1)}/>
  </div>
}

export function Playback() {
  const { index, playing, speed, result, marks } = usePlayer(useShallow(({ index, playing, speed, result, marks }) =>
    ({ index, playing, speed, result, marks })))
  const { seek, toggle } = usePlayer.getState()
  const steps = result?.steps ?? []
  const count = steps.length
  const last = count - 1
  const over = advanceTo(steps, index, false)
  const out = advanceTo(steps, index, true)
  const hasNext = marks.length > 0 && steps.some((s, i) => i > index && marks.includes(s.frames[0].line))
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => seek(index + 1, true), 800 / speed)
    return () => clearTimeout(timer)
  }, [playing, speed, index, seek])
  useShortcuts()
  return <footer>
    <div className="controls">
      <button title="First step" disabled={!index} onClick={() => seek(0)}><SkipBack/></button>
      <button title="Previous step (←)" disabled={!index} onClick={() => seek(index - 1)}><ChevronLeft/></button>
      <button className="primary round" title={playing ? 'Pause' : 'Play'} disabled={count < 2}
        onClick={toggle}>{playing ? <Pause/> : <Play/>}</button>
      <button title="Next step (→)" disabled={index >= last} onClick={() => seek(index + 1)}><ChevronRight/></button>
      <button title="Last step" disabled={index >= last} onClick={() => seek(last)}><SkipForward/></button>
    </div>
    <div className="step">Step <strong>{count ? index + 1 : 0}</strong> / {count}</div>
    <Timeline steps={steps} index={index} marks={marks}/>
    <div className="step-actions">
      {!!marks.length && <button title="Jump to next marker (F8)" disabled={!hasNext} onClick={() => nextMarker()}>
        <BookmarkCheck/></button>}
      <button title="Step over (F10)" disabled={over < 0} onClick={() => seek(over)}><CornerRightDown/></button>
      <button title="Step out (Shift+F10)" disabled={out < 0} onClick={() => seek(out)}><ArrowUpFromDot/></button>
    </div>
    <label className="speed">
      <Gauge size={16}/><select aria-label="Playback speed" value={speed}
        onChange={e => usePlayer.setState({ speed: +e.target.value })}>
        {[0.25, 0.5, 1, 1.5, 2, 4, 8].map(n => <option key={n} value={n}>{n}×</option>)}
      </select><ChevronDown size={14}/>
    </label>
  </footer>
}
