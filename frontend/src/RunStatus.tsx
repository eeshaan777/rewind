import { useShallow } from 'zustand/react/shallow'
import { ChevronDown, ChevronUp, CircleAlert, CircleCheck, Terminal, TriangleAlert,
  TextCursorInput, Check, Copy, ListChecks } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { StepNotes } from './StepNotes'
import { usePlayer } from './player'
import { diagnosticLines } from './diagnostics'

function useRun() {
  return usePlayer(useShallow(({ busy, result, error, elapsed }) => ({ busy, result, error, elapsed })))
}

function outcome({ busy, result, error, elapsed }: ReturnType<typeof useRun>) {
  if (busy) return { label: 'Recording', tone: 'active' }
  if (error) return { label: 'Recorder error', tone: 'bad' }
  if (!result) return { label: 'Ready to run', tone: 'idle' }
  switch (result.status) {
    case 'compile-error':
      return { label: 'Compilation failed', tone: 'bad', detail: 'Diagnostics' }
    case 'trace-limit':
    case 'step-limit':
      return { label: result.status === 'step-limit' ? 'Step limit reached' : 'Trace limit reached',
        tone: 'warning', detail: result.steps.length + ' stops' }
    case 'signal-received':
    case 'exited-signalled':
      return { label: result.status === 'signal-received' ? 'Signal received' : 'Exited by signal',
        tone: 'bad', detail: result.signal ?? 'Unknown signal' }
    case 'exited':
      return { label: 'Nonzero exit', tone: 'bad', detail: 'Exit code ' + result.exitCode }
    case 'exited-normally':
      return { label: elapsed === undefined ? 'Example trace' : 'Trace ready', tone: 'ok', detail: 'Exit code 0' }
  }
}

export function RunStatus() {
  const run = useRun()
  const { label, tone } = outcome(run)
  return <div className="status-wrap">
    <div role="status" className={'status ' + tone}>{label}</div>
    {run.elapsed !== undefined && <small title="From Run to receiving the trace">{run.elapsed} ms</small>}
  </div>
}

function ProgramInput() {
  const stdin = usePlayer(s => s.stdin)
  return <textarea autoFocus spellCheck={false} aria-label="Program input" value={stdin}
    placeholder="Type the input your program will read from stdin, then press Run."
    onChange={e => usePlayer.getState().edit({ stdin: e.target.value })}/>
}

function CopyOutput({ text }: { text: string }) {
  const [label, setLabel] = useState('Copy output')
  useEffect(() => {
    if (label === 'Copy output') return
    const timer = setTimeout(() => setLabel('Copy output'), 1800)
    return () => clearTimeout(timer)
  }, [label])
  return <button className="icon" title={label} onClick={async () => {
    try {
      await navigator.clipboard.writeText(text)
      setLabel('Copied')
    } catch {
      setLabel('Copy failed')
    }
  }}>{label === 'Copied' ? <Check/> : label === 'Copy failed' ? <CircleAlert/> : <Copy/>}</button>
}

type ConsoleProps = { expanded: boolean; toggle: () => void }
export function Console({ expanded, toggle }: ConsoleProps) {
  const run = useRun()
  const { result, error, busy } = run
  const { tone, detail } = outcome(run)
  const tab = usePlayer(s => s.consoleTab)
  const input = tab === 'input', notes = tab === 'notes'
  const filled = usePlayer(s => !!s.stdin)
  const diagnostics = result?.status === 'compile-error' ? result.diagnostics : undefined
  const output = error ?? (result && ('output' in result ? result.output : result.diagnostics))
  const lines = diagnosticLines(diagnostics)
  const Icon = tone === 'ok' ? CircleCheck : tone === 'warning' ? TriangleAlert : CircleAlert
  const Expand = expanded ? ChevronDown : ChevronUp
  const log = useRef<HTMLPreElement>(null)
  useEffect(() => { if (log.current) log.current.scrollTop = 0 }, [output])
  return <section className="console">
    <h2>
      <button aria-pressed={tab === 'output'} onClick={() => usePlayer.setState({ consoleTab: 'output' })}
        title="Output from the entire recording"><Terminal/>Program output</button>
      <button aria-pressed={input} onClick={() => usePlayer.setState({ consoleTab: 'input' })}>
        <TextCursorInput/>Input{filled && <i/>}</button>
      <button aria-pressed={notes} onClick={() => usePlayer.setState({ consoleTab: 'notes' })}>
        <ListChecks/>Step notes</button>
      {tab === 'output' && detail && <span className={tone}><Icon size={14}/>{detail}</span>}
      {tab === 'output' && output && <CopyOutput text={output}/>}
      <button className="icon" onClick={toggle} aria-expanded={expanded}
        title={expanded ? 'Collapse console' : 'Expand console'}><Expand/></button>
    </h2>
    {input ? <ProgramInput/> : notes ? <StepNotes/> :
      <pre ref={log} role="log" tabIndex={0} className={error || diagnostics ? 'bad' : ''}>
        {lines.length > 0 && <span className="diagnostics">{lines.map(n =>
          <button key={n} onClick={() => document.dispatchEvent(new CustomEvent('rewind:diagnostic', { detail: n }))}>
            Line {n}</button>)}</span>}
        {result?.outputTruncated && <span className="warning block">Showing the first 64 KiB of output.</span>}
        {result?.status === 'trace-limit' && <span className="warning block">Partial trace. Size or stack depth limit reached.</span>}
        {output || <span className="muted">{busy ? 'Compiling and recording…' :
          result ? 'No output' : 'Run trusted C++ locally to record a trace.'}</span>}
      </pre>}
  </section>
}
