import { X } from 'lucide-react'
import { useChartPointInspection } from '../hooks/useChartPointInspection'
import type { EstimateHistoryPoint } from '../hooks/useLiveEstimates'

interface LiveTrendChartProps {
  points: EstimateHistoryPoint[]
  name: string
  variant?: 'intraday' | 'daily'
}

export function LiveTrendChart({ points, name, variant = 'intraday' }: LiveTrendChartProps) {
  const width = 760
  const height = 240
  const margin = { top: 18, right: 18, bottom: 36, left: 52 }
  const innerWidth = width - margin.left - margin.right
  const innerHeight = height - margin.top - margin.bottom
  const { activeIndex, selectedIndex, clearSelection, interactionProps } = useChartPointInspection({
    count: points.length,
    width,
    innerWidth,
    marginLeft: margin.left,
  })
  if (!points.length) {
    return <div className="chart-empty">完成一次完整刷新后开始记录，下一分钟形成首个估算点。</div>
  }

  const values = points.map((point) => point.value)
  const rawMin = Math.min(...values)
  const rawMax = Math.max(...values)
  const padding = Math.max((rawMax - rawMin) * 0.14, 0.04)
  const min = rawMin - padding
  const max = rawMax + padding
  const range = max - min || 0.01
  const coordinates = points.map((point, index) => ({
    ...point,
    x: points.length === 1 ? width / 2 : margin.left + (index / (points.length - 1)) * innerWidth,
    y: margin.top + ((max - point.value) / range) * innerHeight,
  }))
  const linePath = coordinates.length > 1
    ? coordinates.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')
    : ''
  const baseline = margin.top + innerHeight
  const areaPath = linePath
    ? `${linePath} L ${coordinates.at(-1)?.x ?? 0} ${baseline} L ${coordinates[0]?.x ?? 0} ${baseline} Z`
    : ''
  const yTicks = Array.from({ length: 4 }, (_, index) => min + (range * index) / 3).reverse()
  const xTickIndices = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])]
  const lastPoint = coordinates.at(-1)
  const activePoint = activeIndex === null ? null : coordinates[activeIndex] ?? null
  const selectedPoint = selectedIndex === null ? null : coordinates[selectedIndex] ?? null
  const firstDate = new Date(points[0].timestamp).toDateString()
  const lastDate = new Date(points.at(-1)?.timestamp ?? '').toDateString()
  const showDate = firstDate !== lastDate
  const timeLabel = (timestamp: string) => {
    const date = new Date(timestamp)
    if (variant === 'daily') return `${date.getMonth() + 1}月${date.getDate()}日`
    const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    return showDate ? `${date.getMonth() + 1}/${date.getDate()} ${time}` : time
  }
  const fullTimeLabel = (timestamp: string) => variant === 'daily'
    ? timestamp.slice(0, 10)
    : new Date(timestamp).toLocaleString('zh-CN', { hour12: false })

  return (
    <div className="history-point-wrap">
      <svg
        className="history-chart live-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${variant === 'daily' ? `${name}近20个交易日` : `${name}盘中`}估算股息率走势，共${points.length}个估值点，点击、滑动或用左右方向键查看股息率`}
        tabIndex={0}
        {...interactionProps}
      >
        {yTicks.map((tick) => {
          const y = margin.top + ((max - tick) / range) * innerHeight
          return (
            <g key={tick}>
              <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="var(--chart-grid)" />
              <text x={margin.left - 9} y={y + 4} textAnchor="end" fill="var(--text-soft)" fontSize="12">{tick.toFixed(2)}%</text>
            </g>
          )
        })}
        {areaPath && <path d={areaPath} fill="var(--accent)" opacity="0.08" />}
        {linePath && <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {activePoint && (
          <g pointerEvents="none">
            <line x1={activePoint.x} x2={activePoint.x} y1={margin.top} y2={height - margin.bottom} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="5 4" />
            <circle cx={activePoint.x} cy={activePoint.y} r="5" fill="var(--accent)" stroke="var(--surface-raised)" strokeWidth="2" />
          </g>
        )}
        {coordinates.map((point) => (
          <g key={point.timestamp}>
            <circle cx={point.x} cy={point.y} r="7" fill="transparent">
              <title>{`${new Date(point.timestamp).toLocaleString('zh-CN', { hour12: false })}：${point.value.toFixed(4)}%${point.coverage !== undefined ? `，有效权重 ${(point.coverage * 100).toFixed(1)}%` : ''}`}</title>
            </circle>
            {points.length <= 120 && <circle cx={point.x} cy={point.y} r="2" fill="var(--surface-raised)" stroke="var(--accent)" strokeWidth="1.3" />}
          </g>
        ))}
        {lastPoint && <circle cx={lastPoint.x} cy={lastPoint.y} r="4.5" fill="var(--accent)" />}
        {selectedPoint && <circle cx={selectedPoint.x} cy={selectedPoint.y} r="7" fill="none" stroke="var(--accent)" strokeWidth="2" pointerEvents="none" />}
        {xTickIndices.map((index) => {
          const point = coordinates[index]
          return point ? (
            <text key={point.timestamp} x={point.x} y={height - 10} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} fill="var(--text-soft)" fontSize="12">
              {timeLabel(point.timestamp)}
            </text>
          ) : null
        })}
      </svg>
      {activePoint && (
        <div className="kline-hover-tooltip" style={activePoint.x < width / 2 ? { left: '8px' } : { right: '8px' }}>
          <strong>{fullTimeLabel(activePoint.timestamp)}</strong>
          <span>估算股息率：{activePoint.value.toFixed(4)}%</span>
          {activePoint.coverage !== undefined && <span>有效权重：{(activePoint.coverage * 100).toFixed(1)}%</span>}
        </div>
      )}
      {selectedPoint && (
        <div className="kline-signal-detail history-point-detail" role="status">
          <div className="kline-signal-detail-copy">
            <strong>{fullTimeLabel(selectedPoint.timestamp)}</strong>
            <span>估算股息率：{selectedPoint.value.toFixed(4)}%</span>
            {selectedPoint.coverage !== undefined && <small>有效权重 {(selectedPoint.coverage * 100).toFixed(1)}%</small>}
          </div>
          <button type="button" onClick={clearSelection} aria-label="关闭股息率详情">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
