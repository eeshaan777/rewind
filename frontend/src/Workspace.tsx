import { ThemePicker } from "./Theme"
import { lazy, Suspense, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Play, Square, CornerDownLeft, ChevronDown, Download, FolderOpen, RotateCcw,
  Keyboard, X, BookOpen, CircleHelp, ShieldCheck, Bookmark } from 'lucide-react'
import { examples } from './examples'
import { usePlayer } from './player'
import { RunStatus } from './RunStatus'
import './workspace.css'

const Editor = lazy(() => import('./Editor'))

function FilePicker() {
  const file = usePlayer(s => s.file)
  const drafts = usePlayer(s => s.drafts)
  const imported = Object.keys(drafts).filter(name => !(name in examples))
  return <label className="picker">
    <BookOpen size={16}/>
    <select aria-label="Example file" value={file} onChange={e => usePlayer.getState().open(e.target.value)}>
      <optgroup label="Examples">
        {Object.entries(examples).map(([name, item]) => <option key={name} value={name}>{item.title}</option>)}
      </optgroup>
      {!!imported.length && <optgroup label="Local files">
        {imported.map(name => <option key={name} value={name}>{name}</option>)}
      </optgroup>}
    </select>
    <ChevronDown size={15}/>
  </label>
}

const bindings = [
  ['Record source and input', 'Ctrl', 'Enter'], ['Stop recording', 'Esc'],
  ['Play or pause', 'Space'], ['Previous or next stop', '←', '→'],
  ['Step over a call', 'F10'], ['Step out to a caller', 'Shift', 'F10'],
  ['Toggle a marker at the cursor', 'F9'], ['Next marker', 'F8'], ['Previous marker', 'Shift', 'F8'],
  ['Open shortcuts', '?'],
]

function Shortcuts() {
  const help = useRef<HTMLDialogElement>(null)
  return <>
    <button className="icon help" title="Keyboard shortcuts and help (?)" onClick={() => {
      usePlayer.setState({ playing: false })
      help.current!.showModal()
    }}><Keyboard size={19}/></button>
    <dialog aria-labelledby="help-title" id="help" ref={help} onClick={e => {
      if (e.target === e.currentTarget) help.current!.close()
    }}>
      <div>
        <h2 id="help-title"><CircleHelp/>Using Rewind
          <button className="icon" title="Close help" onClick={() => help.current!.close()}><X/></button>
        </h2>
        <p>Run records your program once. Replay visits recorded stops. Amber marks the debugger’s
          location. Mint marks values that appeared or changed since the preceding stop.</p>
        <p>Click a line number to revisit that line. Click beside it to pause playback there.
          Select a variable name to explore its history.</p>
        <dl>{bindings.map(([action, ...keys]) => <div key={action}>
          <dt>{action}</dt><dd>{keys.map(k => <kbd key={k}>{k}</kbd>)}</dd>
        </div>)}</dl>
        <p>Arrow keys and Space control replay outside the editor and text fields.
          Focus the timeline and press Home or End to jump to either end.</p>
        <div className="safety"><ShieldCheck/>Run only trusted C++ on this machine.
          Replaying cannot undo files written or other side effects.</div>
      </div>
    </dialog>
  </>
}

export function Header() {
  const busy = usePlayer(s => s.busy)
  const empty = usePlayer(s => !s.source.trim())
  const { run, cancel } = usePlayer.getState()
  return <header>
    <h1 className="brand"><img src="/rewind.svg" alt=""/>Rewind</h1>
    <FilePicker/>
    <RunStatus/>
    <ThemePicker/>
    <Shortcuts/>
    {busy ? <button className="run stop" onClick={cancel}>
      <Square fill="currentColor" size={13}/>Stop<kbd>Esc</kbd>
    </button> : <button className="primary run" disabled={empty} onClick={run}
      title="Record trusted C++ locally (Ctrl+Enter)">
      <Play fill="currentColor" size={14}/>Run<kbd>Ctrl <CornerDownLeft size={12}/></kbd>
    </button>}
  </header>
}

async function importSource(file?: File) {
  if (!file) return
  if (file.size > 65536) return window.alert('Choose a C++ source file up to 64 KiB.')
  try {
    const source = await file.text()
    if (source.includes('\0')) return window.alert('Choose a UTF-8 C++ source file.')
    usePlayer.getState().open(file.name, source)
  } catch {
    window.alert('Could not read this file. Check that it is still accessible.')
  }
}

function download() {
  const { source, file } = usePlayer.getState()
  const link = document.createElement('a')
  link.download = file
  link.href = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function Source() {
  const input = useRef<HTMLInputElement>(null)
  const { result, line, file, edited } = usePlayer(useShallow(s => ({
    result: s.result, line: s.result?.steps[s.index]?.frames[s.frame]?.line, file: s.file,
    edited: !!examples[s.file] && (s.source !== examples[s.file].source || s.stdin !== examples[s.file].stdin),
  })))
  const marked = usePlayer(s => !!line && s.marks.includes(line))
  const restore = () => {
    if (window.confirm('Replace your edits and input with the original file?')) usePlayer.getState().restore()
  }
  return <>
    <div className="file">
      <h2><img src="/cpp.svg" alt=""/>{file}
        {edited && <i title="Edited locally" aria-label="Edited locally"/>}</h2>
      {line && <button className="line-tag" aria-pressed={marked}
        title={(marked ? 'Remove marker on line ' : 'Set replay marker on line ') + line}
        onClick={() => usePlayer.getState().mark(line)}>
        <span>Line {line}</span><Bookmark size={13} fill={marked ? 'currentColor' : 'none'}/>
      </button>}
      <div className="language">C++23</div>
      {edited && <button className="icon" title="Restore original file" onClick={restore}><RotateCcw/></button>}
      <input ref={input} hidden type="file" accept=".cpp,.cc,.cxx,.C,.txt"
        onChange={e => { void importSource(e.target.files?.[0]); e.target.value = '' }}/>
      <button className="icon" title="Open a local C++ file" onClick={() => input.current?.click()}><FolderOpen/></button>
      <button className="icon" title="Download source" onClick={download}><Download/></button>
    </div>
    <Suspense fallback={<div className="editor-loading">Loading editor…</div>}>
      <Editor key={file} line={line} diagnostics={result?.status === 'compile-error' ? result.diagnostics : undefined}/>
    </Suspense>
  </>
}
