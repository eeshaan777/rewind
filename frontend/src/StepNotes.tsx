import { useShallow } from 'zustand/react/shallow'
import { usePlayer } from './player'
import { compare, display, type Frame, type Local } from './trace'

function describe(item: Local, previous: Local) {
  if ('elements' in item && 'elements' in previous) {
    const notes: string[] = []
    if (item.length !== previous.length) notes.push(`${item.name} length ${previous.length} → ${item.length}`)
    item.elements.forEach((value, i) => {
      const old = previous.elements[i]
      if (old !== value) notes.push(`${item.name}[${i}] ${old === undefined ? 'now visible' : old + ' →'} ${value}`)
    })
    if (item.dataAddress && previous.dataAddress && item.dataAddress !== previous.dataAddress) {
      notes.push(`${item.name} has a different data address`)
    }
    return notes
  }
  return display(item) === display(previous) ? [] : [`${item.name} ${display(previous)} → ${display(item)}`]
}

export function changes(current: Frame, before: Frame[], stack: Frame[]) {
  const prior = before.find(f => f.callId === current.callId)
  const notes: string[] = []
  if (!prior) notes.push(`First observation of ${current.function}() #${current.callId}`)
  if (before[0] && !stack.some(f => f.callId === before[0].callId)) {
    notes.push(`${before[0].function}() #${before[0].callId} is no longer on the stack`)
  }
  const delta = compare(current, prior)
  for (const item of current.locals) {
    const { previous, added } = delta(item)
    if (added || !prior) notes.push(`${item.name} visible as ${display(item)}`)
    else if (previous) notes.push(...describe(item, previous))
  }
  if (prior) {
    for (const item of prior.locals) {
      if (!current.locals.some(v => v.name === item.name)) notes.push(`${item.name} is no longer visible`)
    }
  }
  return notes
}

export function StepNotes() {
  const { result, frame, index } = usePlayer(useShallow(({ result, frame, index }) => ({ result, frame, index })))
  const stack = result?.steps[index]?.frames
  if (!stack) return <p className="muted">Record a program to compare consecutive stops.</p>
  const current = stack[frame]
  const before = result?.steps[index - 1]?.frames ?? []
  const notes = changes(current, before, stack)
  return <div className="notes" tabIndex={0} key={index + '-' + frame}>
    <p>Step {index + 1} · {current.function}() #{current.callId} · Line {current.line}
      {index > 0 && <span>Compared with step {index}</span>}</p>
    {notes.length ? <ul>{notes.map((note, i) => <li key={i}>{note}</li>)}</ul> :
      <p>No visible value changes in this frame.</p>}
  </div>
}
