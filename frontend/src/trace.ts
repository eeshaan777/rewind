export type Target = { callId: number; local: number; index?: number }
export type Link = { kind: 'pointer' | 'reference'; address: string; target?: Target }
export type Local = {
  name: string; type: string; argument?: boolean; declaration: number
  address?: string; size?: number; link?: Link
  container?: string; dataAddress?: string; length?: number; truncated?: boolean
} & (
  { value: string } |
  { elements: string[]; length: number; stride?: number; capacity?: number } |
  { status: 'unavailable' }
)
export type Sequence = Extract<Local, { elements: string[] }>
export type Frame = { callId: number; function: string; line: number; locals: Local[] }
export type Steps = { frames: Frame[] }[]
export type Trace = { steps: Steps; outputTruncated?: boolean } & (
  { status: 'compile-error'; diagnostics: string } |
  { status: 'step-limit' | 'trace-limit'; output: string } |
  { status: 'exited-normally' | 'exited' | 'exited-signalled' | 'signal-received'
    signal: string | null; exitCode: number | null; output: string }
)

export function resolveTarget(stack: Frame[], target?: Target) {
  if (!target) return
  const frame = stack.findIndex(f => f.callId === target.callId)
  const item = stack[frame]?.locals[target.local]
  if (!item) return
  const name = item.name + (target.index === undefined ? '' : '[' + target.index + ']')
  const value = 'elements' in item && target.index !== undefined ? item.elements[target.index] : display(item)
  return { frame, item, name, value }
}

export function display(item: Local) {
  if (item.link?.kind === 'pointer' && item.link.address === '0x0') return 'nullptr'
  if ('value' in item) return item.value + (item.truncated ? '…' : '')
  if ('elements' in item) return '[' + item.elements.join(', ') + (item.length > item.elements.length ? ', …]' : ']')
  return 'Unavailable'
}

export function typeName(item: Local) {
  if (item.container === 'std::string') return 'std::string'
  if (item.container === 'std::vector') return item.type.replace(/, std::allocator<.*$/, '>')
  return item.type.replace(/ \[/, '[').replace(/ ([*&])/, '$1')
}

// IDs are local to an invocation. A declaration may be observed in several
// disjoint intervals, e.g. inside a loop. This key never implies object identity.
export function symbolKey(frame: Frame, item: Local) {
  return JSON.stringify([frame.callId, item.name, item.type, item.declaration])
}

function names(locals: Local[]) {
  const index = new Map<string, Local | null>()
  for (const item of locals) index.set(item.name, index.has(item.name) ? null : item)
  return index
}

export function compare(current: Frame, before?: Frame) {
  const currentNames = names(current.locals)
  const previousNames = before && names(before.locals)
  return (item: Local) => {
    const unique = currentNames.get(item.name) === item
    const old = unique && previousNames?.get(item.name)
    const previous = old && old.type === item.type && old.declaration === item.declaration ? old : undefined
    return { previous, added: !!previousNames && unique && !previousNames.has(item.name) }
  }
}

// Step over a nested invocation or out to an observed ancestor. A sibling
// with a reused stack slot is not an ancestor.
export function advanceTo(steps: Steps, index: number, out: boolean) {
  const current = steps[index]?.frames
  if (!current) return -1
  const ids = new Set(current.slice(out ? 1 : 0).map(f => f.callId))
  for (let i = index + 1; i < steps.length; i++) {
    if (ids.has(steps[i].frames[0].callId)) return i
  }
  return -1
}
