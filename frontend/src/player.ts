import { create } from 'zustand'
import { examples, preview, type Program } from './examples'
import type { Target, Trace } from './trace'

export type Panel = 'inspect' | 'memory' | 'history'
type Player = Program & {
  file: string
  drafts: Record<string, Program>
  open: (file: string, imported?: string) => void
  restore: () => void
  tree: boolean
  panel: Panel
  consoleTab: 'output' | 'input' | 'notes'
  watch?: string
  element?: number
  focus?: Target
  marks: number[]
  mark: (line: number) => void
  guides: Record<string, string[]>
  result?: Trace
  error?: string
  busy: boolean
  elapsed?: number
  index: number
  frame: number
  playing: boolean
  speed: number
  edit: (change: Partial<Program>) => void
  cancel: () => void
  run: () => Promise<void>
  seek: (index: number, advance?: boolean) => void
  toggle: () => void
  selectFrame: (frame: number) => void
}

const reset = { result: undefined, error: undefined, index: 0, frame: 0, playing: false,
  watch: undefined, element: undefined, focus: undefined, elapsed: undefined, busy: false }
let pending: AbortController | undefined
function load(file: string, { source, stdin }: Program) {
  return { ...reset, file, source, stdin, marks: [], guides: {}, tree: false,
    panel: 'inspect' as const, consoleTab: 'output' as const, ...preview(file, { source, stdin }) }
}

export const usePlayer = create<Player>((set, get) => ({
  ...load('search.cpp', examples['search.cpp']), speed: 1, drafts: {},
  open(file, imported) {
    pending?.abort()
    const { file: name, source, stdin, drafts } = get()
    const next = { ...drafts, [name]: { source, stdin } }
    if (imported !== undefined) {
      const original = file
      for (let i = 2; file in next || file in examples; ++i) file = original.replace(/(\.[^.]+)?$/, ' (' + i + ')$1')
      next[file] = { source: imported, stdin: '' }
    }
    set({ ...load(file, next[file] ?? examples[file]), drafts: next })
  },
  restore() {
    const { file } = get()
    if (!examples[file]) return
    pending?.abort()
    set(load(file, examples[file]))
  },
  edit(change) {
    pending?.abort()
    set({ ...reset, ...change, ...(change.source === undefined ? {} : { marks: [], guides: {} }) })
  },
  cancel() {
    if (!get().busy) return
    pending?.abort()
    set(reset)
  },
  async run() {
    const { source, stdin, busy } = get()
    if (busy || !source.trim()) return
    const request = new AbortController()
    pending = request
    set({ ...reset, busy: true, consoleTab: 'output' })
    const start = performance.now()
    try {
      const response = await fetch('/api/trace', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, stdin }), signal: request.signal,
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !Array.isArray(data?.steps)) {
        const detail = data?.detail
        throw new Error(Array.isArray(detail) ? detail[0]?.msg :
          detail || 'Cannot reach the recorder. Check the local API on port 8000.')
      }
      if (!request.signal.aborted) set({ result: data, busy: false, elapsed: Math.round(performance.now() - start) })
    } catch (error) {
      if (!request.signal.aborted) {
        const message = error instanceof TypeError ? 'Cannot reach the recorder. Check the local API on port 8000.'
          : error instanceof Error ? error.message : String(error)
        set({ error: message, busy: false })
      }
    } finally {
      if (pending === request) pending = undefined
    }
  },
  selectFrame(frame) {
    set({ frame, playing: false, focus: undefined, watch: undefined, element: undefined })
  },
  mark(line) {
    const { marks } = get()
    set({ marks: marks.includes(line) ? marks.filter(l => l !== line) : [...marks, line] })
  },
  seek(index, advance = false) {
    const { result, marks, playing } = get()
    if (advance && !playing) return
    const last = (result?.steps.length ?? 0) - 1
    const marked = advance && !!result?.steps[index] && marks.includes(result.steps[index].frames[0].line)
    set({ index: Math.max(0, Math.min(index, last)), frame: 0, focus: undefined,
      playing: advance && !marked && index < last })
  },
  toggle() {
    const { result, index, playing } = get()
    const count = result?.steps.length ?? 0
    if (count < 2) return
    if (index === count - 1) set({ index: 0, frame: 0, focus: undefined, playing: true })
    else set({ playing: !playing })
  },
}))
