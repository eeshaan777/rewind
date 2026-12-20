import { useEffect } from 'react'
import { usePlayer } from './player'
import { advanceTo } from './trace'

export function nextMarker(backward = false) {
  const { result, index, marks, seek } = usePlayer.getState()
  if (!result) return
  const delta = backward ? -1 : 1
  for (let i = index + delta; i >= 0 && i < result.steps.length; i += delta) {
    if (marks.includes(result.steps[i].frames[0].line)) {
      seek(i)
      return
    }
  }
}

function key(event: KeyboardEvent) {
  if (event.isComposing || document.querySelector('dialog[open]')) return
  const { index, run, cancel, busy, seek, toggle, result } = usePlayer.getState()
  if (event.key === 'Escape' && busy) {
    event.preventDefault()
    cancel()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault()
    if (!event.repeat) void run()
    return
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'F8' || event.key === 'F10') {
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'F8') nextMarker(event.shiftKey)
    else if (result) {
      const next = advanceTo(result.steps, index, event.shiftKey)
      if (next >= 0) seek(next)
    }
    return
  }
  if (event.target instanceof Element &&
      event.target.closest('.monaco-editor, input, textarea, select, [role="separator"], .cells, pre, details')) return
  if (event.key === '?') {
    document.querySelector<HTMLButtonElement>('.help')?.click()
  } else if (event.shiftKey) return
  else if (event.key === 'ArrowLeft') seek(index - 1)
  else if (event.key === 'ArrowRight') seek(index + 1)
  else if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
    if (!event.repeat) toggle()
  } else return
  event.preventDefault()
}

export function useShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
}
