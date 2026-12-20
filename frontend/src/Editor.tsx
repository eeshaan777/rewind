import { useEffect, useRef } from 'react'
import { editor, Range, KeyCode } from 'monaco-editor/editor'
import 'monaco-editor/languages/definitions/cpp/register'
import Worker from 'monaco-editor/editor/editor.worker.js?worker'
import { usePlayer } from './player'
import { currentTheme, useTheme } from './Theme'
import { diagnosticLines } from './diagnostics'

Object.assign(self, { MonacoEnvironment: { getWorker: () => new Worker() } })
editor.defineTheme('graphite', {
  base: 'vs-dark', inherit: true,
  rules: [
    { token: 'keyword', foreground: 'C5A4FF' },
    { token: 'number', foreground: 'FFB687' },
    { token: 'string', foreground: '89DDB5' },
    { token: 'identifier', foreground: 'D3E0F0' },
    { token: 'keyword.directive', foreground: '8BBFFF' },
    { token: 'comment', foreground: '8391AB', fontStyle: 'italic' },
    { token: 'delimiter', foreground: 'AAB8CF' },
  ],
  colors: {
    'editor.background': '#0D1117', 'editorLineNumber.foreground': '#7886A0',
    'editorLineNumber.activeForeground': '#AEBBD0', 'editor.selectionBackground': '#493878',
    'editorIndentGuide.background1': '#202633', 'editorIndentGuide.activeBackground1': '#39445A',
    'scrollbar.shadow': '#00000000',
  },
})

editor.defineTheme('paper', {
  base: 'vs', inherit: true,
  rules: [
    { token: 'keyword', foreground: '6934B9' },
    { token: 'identifier', foreground: '223852' },
    { token: 'number', foreground: '98410B' },
    { token: 'string', foreground: '126249' },
    { token: 'comment', foreground: '556982', fontStyle: 'italic' },
  ],
  colors: {
    'editor.background': '#FCFCFA', 'editorLineNumber.foreground': '#5B697C',
    'editor.selectionBackground': '#DED3FC', 'editorIndentGuide.background1': '#E4E6EB',
    'scrollbar.shadow': '#00000000',
  },
})
editor.defineTheme('lagoon', {
  base: 'vs-dark', inherit: true,
  rules: [
    { token: 'keyword', foreground: '65E0CC' },
    { token: 'identifier', foreground: 'D3E7F1' },
    { token: 'number', foreground: 'FFBD85' },
    { token: 'string', foreground: 'B6DC92' },
    { token: 'comment', foreground: '88A6B7', fontStyle: 'italic' },
  ],
  colors: {
    'editor.background': '#081B23', 'editorLineNumber.foreground': '#7C9DAD',
    'editor.selectionBackground': '#245664', 'editorIndentGuide.background1': '#1A3844',
    'scrollbar.shadow': '#00000000',
  },
})

function jumpToLine(line: number) {
  const { result, index, seek } = usePlayer.getState()
  if (!result) return
  const hits = (step: number) => result.steps[step].frames[0].line === line
  const next = result.steps.findIndex((_, i) => i > index && hits(i))
  const target = next < 0 ? result.steps.findIndex((_, i) => hits(i)) : next
  if (target >= 0) seek(target)
}

function createEditor(host: HTMLDivElement) {
  const { source, edit, mark } = usePlayer.getState()
  const view = editor.create(host, {
    value: source, language: 'cpp', theme: currentTheme(), automaticLayout: true,
    fontFamily: 'JetBrains Mono, monospace', fontSize: 14, lineHeight: 25,
    wordWrap: 'on', wrappingIndent: 'indent',
    padding: { top: 18, bottom: 16 }, minimap: { enabled: false },
    scrollBeyondLastLine: false, folding: false, glyphMargin: true, lineNumbersMinChars: 3,
    lineDecorationsWidth: 22, renderLineHighlight: 'none', stickyScroll: { enabled: false },
    overviewRulerLanes: 0, hideCursorInOverviewRuler: true, renderWhitespace: 'none', renderFinalNewline: 'on',
    scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
    accessibilitySupport: 'auto', ariaLabel: 'C++ source code', tabSize: 4,
    cursorBlinking: 'smooth', matchBrackets: 'near',
  })
  view.onDidChangeModelContent(() => {
    const next = view.getValue()
    if (usePlayer.getState().source !== next) edit({ source: next })
  })
  // Clicking a line number selects the entire line, ending at column 1
  // on the following line. Mark the selected line, not that trailing cursor.
  view.addCommand(KeyCode.F9, () => mark(view.getSelection()!.startLineNumber))
  view.onMouseDown(({ target }) => {
    if (!target.position) return
    if (target.type === editor.MouseTargetType.GUTTER_GLYPH_MARGIN) mark(target.position.lineNumber)
    if (target.type === editor.MouseTargetType.GUTTER_LINE_NUMBERS) jumpToLine(target.position.lineNumber)
  })
  return view
}

export default function Editor({ line, diagnostics }: { line?: number; diagnostics?: string }) {
  const theme = useTheme()
  useEffect(() => editor.setTheme(theme), [theme])
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<editor.IStandaloneCodeEditor | null>(null)
  const markers = usePlayer(s => s.marks)
  const steps = usePlayer(s => s.result?.steps)
  useEffect(() => {
    const view = createEditor(host.current!)
    instance.current = view
    // Avoid remounting Monaco (and losing undo history) on every step.
    const unsubscribe = usePlayer.subscribe((next, prev) => {
      if (next.source !== prev.source && next.file === prev.file && next.source !== view.getValue()) {
        view.setValue(next.source)
      }
    })
    const reveal = (event: Event) => {
      const lineNumber = (event as CustomEvent<number>).detail
      view.revealLineInCenter(lineNumber)
      view.setPosition({ lineNumber, column: 1 })
      view.focus()
    }
    document.addEventListener('rewind:diagnostic', reveal)
    return () => {
      unsubscribe()
      document.removeEventListener('rewind:diagnostic', reveal)
      const model = view.getModel()
      view.dispose()
      model?.dispose()
    }
  }, [])
  useEffect(() => {
    if (!steps?.length) return
    const hits = new Map<number, number>()
    for (const { frames } of steps) {
      const n = frames[0].line
      hits.set(n, (hits.get(n) ?? 0) + 1)
    }
    const marks = instance.current!.createDecorationsCollection(Array.from(hits, ([n, count]) => ({
      range: new Range(n, 1, n, 1),
      options: {
        linesDecorationsClassName: 'recorded',
        glyphMarginHoverMessage: { value: count + (count === 1 ? ' stop' : ' stops') + ' · Click to mark for playback' },
      },
    })))
    return () => marks.clear()
  }, [steps])
  useEffect(() => {
    const view = instance.current!
    const marks = view.createDecorationsCollection(markers.map(n => ({
      range: new Range(n, 1, n, 1),
      options: { glyphMarginClassName: 'marker', glyphMarginHoverMessage: { value: 'Pause replay here' } },
    })))
    return () => marks.clear()
  }, [markers])
  useEffect(() => {
    const view = instance.current!
    const errors = diagnosticLines(diagnostics)
    const lines = (line ? [line] : errors).filter(n => n <= view.getModel()!.getLineCount())
    if (!lines.length) return
    const marks = view.createDecorationsCollection(lines.map(n => ({
      range: new Range(n, 1, n, 1),
      options: errors.length ? { isWholeLine: true, className: 'error-line', lineNumberClassName: 'error-number' }
        : { isWholeLine: true, className: 'rewind-stop', marginClassName: 'stop-margin',
          linesDecorationsClassName: 'arrow', lineNumberClassName: 'current-number' },
    })))
    view.revealLineInCenterIfOutsideViewport(lines[0])
    return () => marks.clear()
  }, [line, diagnostics])
  return <div className="editor min-h-0 overflow-hidden" ref={host}/>
}
