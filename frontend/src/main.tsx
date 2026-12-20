import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { GripVertical } from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import './style.css'
import { Header, Source } from './Workspace'
import { Inspector } from './Inspector'
import { Console } from './RunStatus'
import { Playback } from './Playback'
import './themes.css'

function App() {
  const [width, setWidth] = useState(54)
  const resize = (n: number) => setWidth(Math.max(38, Math.min(70, n)))
  const [expanded, setExpanded] = useState(false)
  return <>
    <Header/>
    <main style={{gridTemplateColumns: `${width}% 0 minmax(0, 1fr)`}}>
      <article className={expanded ? 'expanded' : ''}>
        <Source/>
        <Console expanded={expanded} toggle={() => setExpanded(v => !v)}/>
      </article>
      <div className="divider" role="separator" aria-label="Editor width" aria-orientation="vertical"
        aria-valuenow={Math.round(width)} aria-valuemin={38} aria-valuemax={70} tabIndex={0}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const bounds = e.currentTarget.parentElement!.getBoundingClientRect()
          resize(100 * (e.clientX - bounds.left) / bounds.width)
        }} onDoubleClick={() => resize(54)}
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          if (e.key === 'Home') resize(38)
          if (e.key === 'End') resize(70)
          if (e.key === 'ArrowLeft') resize(width - 2)
          if (e.key === 'ArrowRight') resize(width + 2)
        }}><GripVertical size={14}/></div>
      <Inspector/>
    </main>
    <Playback/>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
