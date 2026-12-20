import { memo } from 'react'
import { intervals, type Series } from './observations'
import { usePlayer } from './player'

// Preserve gaps and discrete steps. Each symbol has its own vertical scale.
// The amber playhead is shared across rows and never rebuilds the paths.
export const VariableTrend = memo(function VariableTrend({ series, count }: {
  series?: Series; count: number
}) {
  if (!series) return <td className="trend"/>
  const groups = intervals(series)
  const values = groups.map(g => Number(g.value))
  const numeric = groups.every((g, i) => /^-?\d+(\.\d+)?$/.test(g.value) && Number.isFinite(values[i]))
  const min = Math.min(...values), span = Math.max(...values) - min
  const width = 120 / count
  let previous = -2
  const path = groups.map(({ start, end }, i) => {
    const continuous = numeric && previous === start - 1
    const y = numeric && span && Number.isFinite(span) ? 18 - 12 * (values[i] - min) / span : 12
    previous = end
    return (continuous ? 'V' + y : 'M' + start * width + ' ' + y) + 'H' + (end + 1) * width
  }).join('')
  return <td className="trend">
    <button title={'Explore recorded history · ' + series.label}
      aria-label={'History of ' + series.label}
      onClick={() => usePlayer.setState({ watch: series.id, panel: 'history', element: undefined, playing: false })}>
      <svg viewBox="0 0 120 24" preserveAspectRatio="none" aria-hidden>
        <path d={path} vectorEffect="non-scaling-stroke"/>
      </svg>
    </button>
  </td>
})
