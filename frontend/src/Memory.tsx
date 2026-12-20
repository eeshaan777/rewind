import { useEffect, useRef } from 'react'
import { ArrowRight, Cpu, Link2 } from 'lucide-react'
import { usePlayer } from './player'
import { resolveTarget, symbolKey, typeName, type Frame, type Target } from './trace'

function follow(frame: number, focus: Target) {
  usePlayer.setState({ frame, focus, playing: false, watch: undefined, element: undefined })
}

export function Memory({ stack, current }: { stack: Frame[]; current: Frame }) {
  const focus = usePlayer(s => s.focus)
  const highlight = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    if (focus) highlight.current?.scrollIntoView({ block: 'nearest' })
  }, [focus])
  const links = stack.flatMap((frame, depth) => frame.locals.flatMap((item, local) => {
    const link = item.link
    if (!link) return []
    const match = resolveTarget(stack, link.target)
    const isNull = link.kind === 'pointer' && link.address === '0x0'
    const id = frame.callId + '-' + local
    return <div className="binding" key={id}>
      <button onClick={() => follow(depth, { callId: frame.callId, local })}>
        <small>{frame.function} · #{frame.callId}</small>
        <b>{link.kind === 'reference' ? '&' : '*'} {item.name}</b>
      </button>
      <div title={link.kind === 'reference' ? 'Reference address' : 'Pointer value'}>
        <code>{link.address}</code><i/><ArrowRight size={16}/>
      </div>
      {match ? <button onClick={() => follow(match.frame, link.target!)}>
        <small>{stack[match.frame].function} · #{link.target!.callId}</small>
        <b>{match.name} <em>= {match.value}</em></b>
      </button> : <span className="unresolved">{isNull ? 'nullptr' : 'No visible match'}</span>}
    </div>
  }))
  return <>
    <section className="relationships">
      <h2><Link2/>Address matches <small>{links.length}</small></h2>
      {links.length ? <>
        <div className="bindings">{links}</div>
        <p>Across active frames at this stop. A match uses both address and type.</p>
      </> : <p>No pointers or references visible on the stack.</p>}
    </section>
    <section className="storage">
      <h2><Cpu/>Storage <span>{current.function}() · #{current.callId}</span></h2>
      {current.locals.length ? <table>
        <thead><tr><th>Variable</th><th>Address</th><th>Bytes</th></tr></thead>
        <tbody>{current.locals.map((item, i) => {
          const selected = focus?.callId === current.callId && focus.local === i
          const ref = item.link?.kind === 'reference'
          const data = item.container && item.dataAddress && item.dataAddress !== item.address
          return <tr key={i} className={selected ? 'highlight' : ''} ref={selected ? highlight : undefined}>
            <td><button title={'Show history of ' + item.name} onClick={() => usePlayer.setState({
              watch: symbolKey(current, item), element: selected ? focus.index : undefined,
              panel: 'history', playing: false,
            })}>{item.name}{selected && focus.index !== undefined && '[' + focus.index + ']'}</button>
              <small title={item.type}>{typeName(item)}</small></td>
            <td>{ref ? 'Alias' : item.address ?? '—'}
              {data && <small>Data {item.dataAddress}</small>}
              {selected && focus.index !== undefined && 'elements' in item && item.dataAddress && item.stride &&
                <small>Cell 0x{(BigInt(item.dataAddress) + BigInt(focus.index * item.stride)).toString(16)}</small>}
            </td>
            <td>{item.size ?? '—'}{item.container === 'std::vector' && 'elements' in item &&
              <small title="Element capacity">cap {item.capacity}</small>}</td>
          </tr>
        })}</tbody>
      </table> : <p>No visible storage in this frame.</p>}
      {!!current.locals.length && <p>Bytes describe the local object. A container’s separate data buffer is excluded.</p>}
    </section>
  </>
}
