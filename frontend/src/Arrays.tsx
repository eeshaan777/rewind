import { memo, useRef } from 'react'
import { Brackets, ChevronDown, MoveDown, Signpost } from 'lucide-react'
import { examples } from './examples'
import { usePlayer } from './player'
import { display, resolveTarget, symbolKey, typeName, type Frame, type Sequence } from './trace'

type Props = { current: Frame; stack: Frame[]; item: Sequence; previous?: Sequence }

function Guides({ names, active, id, preset }: {
  names: string[]; active: string[]; id: string; preset: boolean
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  function change(name: string) {
    const next = active.includes(name) ? active.filter(n => n !== name) : [...active, name]
    usePlayer.setState(s => ({ guides: { ...s.guides, [id]: next } }))
  }
  return <details ref={ref} className="guides" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
  }} onKeyDown={e => {
    if (e.key === 'Escape') {
      e.currentTarget.open = false
      e.currentTarget.querySelector('summary')?.focus()
    }
  }}>
    <summary title="Choose which values to show as array indices" onClick={() => usePlayer.setState({playing: false})}>
      <Signpost size={14}/>Index guides<ChevronDown size={13}/></summary>
    <div>
      <strong>Show as indices</strong>
      {names.map(name => <label key={name}>
        <input checked={active.includes(name)} type="checkbox" onChange={() => change(name)}/>{name}</label>)}
      <p>{preset ? 'Preset for this example.' : 'Manual guides for this array.'} Only visible, in-range indices appear.</p>
    </div>
  </details>
}

const Cell = memo(function Cell({ index, value, previous, guide, pointer, watch, primary }: {
  index: number; value: string; previous?: string; guide: string; pointer: string; watch: string; primary: boolean
}) {
  const changed = previous !== undefined && previous !== value
  const label = [guide, pointer].filter(Boolean).join(', ')
  return <button className={'cell' + (pointer ? ' pointed' : primary ? ' guided pivot' : guide ? ' guided' : '')}
    onClick={() => usePlayer.setState({ watch, panel: 'history', playing: false, element: index })}
    title={`[${index}] = ${value}` + (changed ? ' · Previously ' + previous : '') + ' · Show history'}>
    <span>{index}</span>
    <b className={changed ? 'changed' : ''}>
      {changed && <i aria-label="Changed"/>}{value}</b>
    {label && <em><MoveDown size={14}/>{label}</em>}
  </button>
})

export function Arrays({ current, item, stack, previous }: Props) {
  const id = symbolKey(current, item)
  const manual = usePlayer(s => s.guides[id])
  const preset = usePlayer(s => {
    const example = examples[s.file]
    return current.function === 'main' && example?.source === s.source ? example.guides?.[item.name] : undefined
  })
  const primary = usePlayer(s => preset && examples[s.file].primaryIndex)
  const active = manual ?? preset ?? []
  const choices = current.locals.filter(v => 'value' in v && !v.link && /^-?\d+$/.test(v.value))
  const names = new Set<string>(), duplicates = new Set<string>()
  for (const v of current.locals) {
    if (names.has(v.name)) duplicates.add(v.name)
    names.add(v.name)
  }
  const guideNames = choices.map(v => v.name).filter(n => !duplicates.has(n))
  const guides = new Map<number, string[]>()
  const pointers = new Map<number, string[]>()
  function add(map: Map<number, string[]>, index: number, label: string) {
    map.set(index, [...(map.get(index) ?? []), label])
  }
  for (const v of choices) {
    if (active.includes(v.name) && !duplicates.has(v.name)) add(guides, Number(display(v)), v.name)
  }
  for (const v of current.locals) {
    const target = v.link?.target
    if (target?.index !== undefined && resolveTarget(stack, target)?.item === item) add(pointers, target.index, v.name)
  }
  return <section className="array">
    <div className="array-name"><Brackets size={18}/>
      <button title={'Show history of ' + item.name} onClick={() =>
        usePlayer.setState({ watch: id, panel: 'history', element: undefined, playing: false })}>{item.name}</button>
      <span title={item.type}>{typeName(item)}</span>
      {item.length > item.elements.length ? <small>Showing {item.elements.length} of {item.length}</small>
        : item.container && <small>{item.length} elements</small>}
      {!!guideNames.length && !!item.elements.length &&
        <Guides names={guideNames} active={active} id={id} preset={!!preset && !manual}/>}
    </div>
    {item.elements.length ?
      <div className="cells" role="region" aria-label={item.name + ' elements'} tabIndex={0}>
        {item.elements.map((value, j) =>
          <Cell key={j} index={j} value={value} previous={previous?.elements[j]} watch={id}
            primary={!!primary && !!guides.get(j)?.includes(primary)}
            guide={guides.get(j)?.join(', ') ?? ''} pointer={pointers.get(j)?.join(', ') ?? ''}/>)}
      </div> : <p>Empty container</p>}
  </section>
}
