import { useLayoutEffect, useMemo, useRef } from 'react'
import { ChevronRight, Layers3, Network } from 'lucide-react'
import { usePlayer } from './player'
import { type Frame, type Steps } from './trace'
import './calls.css'

type Call = { id: number; parent?: number; first: number; firstFrame: number; label: string }

function history(steps: Steps) {
  const seen = new Map<number, Call>()
  const counts = steps.map(({ frames }, first) => {
    for (let i = frames.length - 1; i >= 0; i--) {
      const { callId: id, function: name, locals } = frames[i]
      if (seen.has(id)) continue
      const args = locals.filter(v => v.argument).map(v => 'value' in v ? v.value : '…')
      const label = name + '(' + args.join(', ') + ')'
      seen.set(id, { id, parent: frames[i + 1]?.callId, first, firstFrame: i, label })
    }
    return seen.size
  })
  return { all: Array.from(seen.values()), counts }
}

const column = 98
const row = 63
type Node = Call & { x: number; y: number; children: Node[] }

function layout(calls: Call[]) {
  const nodes = new Map<number, Node>()
  const roots: Node[] = []
  for (const call of calls) {
    const node = { ...call, x: 0, y: 0, children: [] }
    nodes.set(call.id, node)
    const parent = call.parent === undefined ? undefined : nodes.get(call.parent)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  // Give each leaf one column, then center a caller over its children.
  let leaves = 0
  let height = 0
  function place(node: Node, depth: number) {
    node.y = depth * row + row / 2
    height = Math.max(height, (depth + 1) * row)
    const children = node.children
    children.forEach(child => place(child, depth + 1))
    node.x = children.length ? (children[0].x + children[children.length - 1].x) / 2
      : (leaves++ + 0.5) * column
  }
  roots.forEach(root => place(root, 0))
  return { nodes: Array.from(nodes.values()), width: leaves * column, height }
}

function Tree({ calls, stack, frame }: { calls: Call[]; stack: Frame[]; frame: number }) {
  const { nodes, width, height } = useMemo(() => layout(calls), [calls])
  const selected = stack[frame]?.callId
  const active = new Map(stack.map((f, i) => [f.callId, i]))
  const focus = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    focus.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected, calls.length])
  function inspect(node: Call) {
    const current = active.get(node.id)
    if (current === undefined) {
      usePlayer.setState({ index: node.first, frame: node.firstFrame, playing: false, focus: undefined, watch: undefined, element: undefined })
    } else {
      usePlayer.getState().selectFrame(current)
    }
  }
  return <>
    <div className="legend"><span>Selected</span><span>On stack</span><span>Earlier</span></div>
    <div className="tree-scroll">
      <div className="tree" style={{ width, height }}>
        <svg width={width} height={height} aria-hidden="true">
          {nodes.map(n => n.children.map(c => {
            const mid = (n.y + c.y) / 2
            return <path key={c.id} className={active.has(c.id) ? 'branch' : ''}
              d={`M${n.x} ${n.y + 17} C${n.x} ${mid + 6} ${c.x} ${mid - 6} ${c.x} ${c.y - 17}`}/>
          }))}
        </svg>
        {nodes.map(n => {
          const action = active.has(n.id) ? 'Inspect on stack' : 'Go to step ' + (n.first + 1)
          return <button key={n.id} style={{ left: n.x, top: n.y }}
            ref={selected === n.id ? focus : undefined} aria-pressed={selected === n.id}
            className={active.has(n.id) ? 'on-stack' : ''} onClick={() => inspect(n)}
            title={`#${n.id} ${n.label} · ${action}`} aria-label={`#${n.id} ${n.label} · ${action}`}>
            <small>#{n.id}</small> <span>{n.label}</span>
          </button>
        })}
      </div>
    </div>
  </>
}

type Props = { steps?: Steps; index: number; frame: number }

export function Calls({ steps, index, frame }: Props) {
  const tree = usePlayer(s => s.tree)
  const stack = steps?.[index]?.frames ?? []
  const { all, counts } = useMemo(() => history(steps ?? []), [steps])
  // The first-seen order makes every earlier view a prefix, including on rewind.
  const count = counts[index] ?? 0
  const calls = useMemo(() => all.slice(0, count), [all, count])
  return <section className={tree ? "calls branching" : "calls"}>
    <div className="views">
      <button aria-pressed={!tree} onClick={() => usePlayer.setState({ tree: false })}>
        <Layers3/>Call stack <small>{stack.length}</small>
      </button>
      <button aria-pressed={tree} onClick={() => usePlayer.setState({ tree: true })}>
        <Network/>Call tree <small>{calls.length}</small>
      </button>
    </div>
    {tree ? calls.length ? <Tree calls={calls} stack={stack} frame={frame}/> : <p>No recorded calls</p>
      : <div className="stack">
        {stack.map((f, i) => <button key={f.callId} aria-pressed={frame === i}
          onClick={() => usePlayer.getState().selectFrame(i)}>
          <ChevronRight size={16}/>{f.function}()<small>#{f.callId}</small><span>Line {f.line}</span>
        </button>)}
        {!stack.length && <p>No active frames</p>}
      </div>}
  </section>
}
