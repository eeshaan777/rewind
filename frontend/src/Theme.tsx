import { useSyncExternalStore } from 'react'
import { Check, Monitor, Moon, Palette, Sun, Waves } from 'lucide-react'

const options = [
  ['graphite', 'Graphite', Moon],
  ['paper', 'Paper', Sun],
  ['lagoon', 'Lagoon', Waves],
  ['system', 'System', Monitor],
] as const
type Choice = typeof options[number][0]
const media = window.matchMedia('(prefers-color-scheme: light)')
const key = 'rewind.theme'
let choice: Choice = 'graphite'
try {
  const stored = localStorage.getItem(key)
  choice = options.find(([id]) => id === stored)?.[0] ?? choice
} catch { /* Storage is optional. */ }

const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export function currentTheme() {
  return choice === 'system' ? media.matches ? 'paper' : 'graphite' : choice
}
export function useTheme() {
  return useSyncExternalStore(subscribe, currentTheme)
}
function apply() {
  document.documentElement.dataset.theme = currentTheme()
  listeners.forEach(fn => fn())
}
media.addEventListener('change', apply)
apply()

export function ThemePicker() {
  const selected = useSyncExternalStore(subscribe, () => choice)
  return <details className="theme-picker"
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}
    onKeyDown={e => {
      if (e.key === 'Escape') {
        e.currentTarget.open = false
        e.currentTarget.querySelector('summary')?.focus()
      }
    }}>
    <summary title="Change theme" aria-label="Change theme"><Palette size={18}/></summary>
    <div role="group" aria-label="Color theme">
      {options.map(([id, name, Icon]) => <button key={id} aria-pressed={id === selected}
        onClick={e => {
          choice = id
          try { localStorage.setItem(key, choice) } catch { /* Keep the session choice. */ }
          apply()
          const picker = e.currentTarget.closest('details')!
          picker.open = false
          picker.querySelector('summary')?.focus()
        }}>
        <Icon size={16}/>{name}{id === selected && <Check size={15}/>}
      </button>)}
    </div>
  </details>
}
