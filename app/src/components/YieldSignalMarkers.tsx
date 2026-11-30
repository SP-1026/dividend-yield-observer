import { getYieldSignal } from '../lib/valuation'
import type { IndexValuation, YieldSignal, YieldThresholds } from '../lib/valuation'

interface SignalPoint {
  timestamp: string
  x: number
  y: number
  value: number | null
  high?: number
  low?: number
}

interface SignalEvent extends SignalPoint {
  signal: YieldSignal
}

export interface YieldSignalSelection {
  timestamp: string
  signal: 'B' | 'S'
  value: number
}

interface YieldSignalMarkersProps {
  points: SignalPoint[]
  record: IndexValuation
  thresholds?: YieldThresholds
  crossingsOnly?: boolean
  onSelect: (selection: YieldSignalSelection) => void
}

export function YieldSignalMarkers({ points, record, thresholds, crossingsOnly = false, onSelect }: YieldSignalMarkersProps) {
  const events = points.reduce<SignalEvent[]>((accumulator, point) => {
    const signal = getYieldSignal(record, point.value, thresholds)
    if (!crossingsOnly || accumulator.length === 0 || accumulator.at(-1)?.signal !== signal) {
      accumulator.push({ ...point, signal })
    }
    return accumulator
  }, [])

  return (
    <>
      {events.map((point, index) => {
        if (point.value === null || point.signal === null) return null
        const isBuy = point.signal === 'B'
        const color = isBuy ? 'var(--negative)' : 'var(--positive)'
        const anchorY = isBuy ? point.high ?? point.y : point.low ?? point.y
        const rectY = isBuy ? anchorY - 30 : anchorY + 10
        const signal: 'B' | 'S' = point.signal
        const value: number = point.value
        const select = () => onSelect({ timestamp: point.timestamp, signal, value })
        return (
          <g
            key={`${point.timestamp}-${index}-${point.signal}`}
            className="yield-signal-marker"
            data-signal={point.signal}
            data-timestamp={point.timestamp}
            data-yield={point.value}
            role="button"
            tabIndex={0}
            aria-label={`${point.timestamp} ${isBuy ? '买入' : '卖出'}信号，股息率 ${point.value.toFixed(3)}%`}
            onClick={(event) => { event.stopPropagation(); select() }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                select()
              }
            }}
          >
            <title>{`${new Date(point.timestamp).toLocaleDateString('zh-CN')} ${isBuy ? '买入' : '卖出'}信号：${point.value.toFixed(3)}%`}</title>
            <rect
              x={point.x - 12}
              y={rectY}
              width="24"
              height="24"
              fill={color}
              stroke={color}
              strokeWidth="1.5"
            />
            <text
              x={point.x}
              y={rectY + 17}
              textAnchor="middle"
              fill="var(--pine-950)"
              fontSize="13"
              fontFamily="'Press Start 2P', monospace"
              fontWeight="700"
            >
              {point.signal}
            </text>
          </g>
        )
      })}
    </>
  )
}
