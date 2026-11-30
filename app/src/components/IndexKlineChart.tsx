import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { X } from 'lucide-react'
import { YieldSignalMarkers } from './YieldSignalMarkers'
import type { YieldSignalSelection } from './YieldSignalMarkers'
import type { IndexKlinePoint } from '../lib/live'
import { getYieldSignal } from '../lib/valuation'
import type { IndexValuation, YieldThresholds } from '../lib/valuation'

interface IndexKlineChartProps {
  points: IndexKlinePoint[]
  record: IndexValuation
  thresholds: YieldThresholds
}

export function IndexKlineChart({ points, record, thresholds }: IndexKlineChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [selectedSignal, setSelectedSignal] = useState<YieldSignalSelection | null>(null)
  if (!points.length) return <div className="chart-empty">暂无指数 K 线数据</div>

  const width = 900
  const height = 300
  const margin = { top: 18, right: 18, bottom: 40, left: 58 }
  const innerWidth = width - margin.left - margin.right
  const innerHeight = height - margin.top - margin.bottom
  const rawMin = Math.min(...points.map((point) => point.low))
  const rawMax = Math.max(...points.map((point) => point.high))
  const padding = Math.max((rawMax - rawMin) * 0.035, 0.5)
  const min = rawMin - padding
  const max = rawMax + padding
  const range = max - min || 1
  const y = (value: number) => margin.top + ((max - value) / range) * innerHeight
  const candleWidth = Math.max(1.2, (innerWidth / points.length) * 0.62)
  const coordinates = points.map((point, index) => ({
    ...point,
    x: points.length === 1 ? width / 2 : margin.left + (index / (points.length - 1)) * innerWidth,
    openY: y(point.open),
    closeY: y(point.close),
    highY: y(point.high),
    lowY: y(point.low),
  }))
  const yTicks = Array.from({ length: 5 }, (_, index) => min + (range * index) / 4).reverse()
  const xTickIndices = [...new Set([0, Math.floor((points.length - 1) / 3), Math.floor((points.length - 1) * 2 / 3), points.length - 1])]
  const dateLabel = (date: string) => {
    const [year, month, day] = date.split('-')
    return `${year}/${month}/${day}`
  }

  const activePoint = activeIndex === null ? null : coordinates[activeIndex] ?? null
  const selectedPoint = selectedSignal ? coordinates.find((point) => point.date === selectedSignal.timestamp) : null
  const selectedDetails = selectedSignal && selectedPoint && selectedPoint.value !== null
    && getYieldSignal(record, selectedPoint.value, thresholds) === selectedSignal.signal
    ? { ...selectedSignal, value: selectedPoint.value }
    : null
  const updateActivePoint = (event: ReactPointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width) return
    const svgX = ((event.clientX - bounds.left) / bounds.width) * width
    const ratio = (svgX - margin.left) / innerWidth
    const index = Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1))))
    setActiveIndex(index)
  }

  return (
    <div className="index-kline-wrap">
      <svg
        className="history-chart index-kline-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${record.name}指数K线，当前显示${points.length}个交易日，滑动可查看日期`}
        onPointerMove={updateActivePoint}
        onPointerDown={updateActivePoint}
        onPointerLeave={() => setActiveIndex(null)}
      >
        {yTicks.map((tick) => {
          const tickY = y(tick)
          return (
            <g key={tick}>
              <line x1={margin.left} x2={width - margin.right} y1={tickY} y2={tickY} stroke="var(--chart-grid)" />
              <text x={margin.left - 10} y={tickY + 4} textAnchor="end" fill="var(--text-soft)" fontSize="12">{tick.toFixed(2)}</text>
            </g>
          )
        })}
        {coordinates.map((point) => {
          const isUp = point.close >= point.open
          const color = isUp ? 'var(--negative)' : 'var(--positive)'
          const bodyY = Math.min(point.openY, point.closeY)
          const bodyHeight = Math.max(1, Math.abs(point.closeY - point.openY))
          return (
            <g key={point.date}>
              <title>{`${point.date} 开 ${point.open.toFixed(2)} 高 ${point.high.toFixed(2)} 低 ${point.low.toFixed(2)} 收 ${point.close.toFixed(2)}`}</title>
              <line x1={point.x} x2={point.x} y1={point.highY} y2={point.lowY} stroke={color} strokeWidth="1" />
              <rect x={point.x - candleWidth / 2} y={bodyY} width={candleWidth} height={bodyHeight} fill={color} />
            </g>
          )
        })}
        {activePoint && (
          <g pointerEvents="none">
            <line x1={activePoint.x} x2={activePoint.x} y1={margin.top} y2={height - margin.bottom} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="5 4" />
            <circle cx={activePoint.x} cy={activePoint.closeY} r="4" fill="var(--accent)" stroke="var(--surface-raised)" strokeWidth="2" />
          </g>
        )}
        <YieldSignalMarkers
          points={coordinates.map((point) => ({
            timestamp: point.date,
            x: point.x,
            y: point.closeY,
            high: point.highY,
            low: point.lowY,
            value: point.value,
          }))}
          record={record}
          thresholds={thresholds}
          crossingsOnly
          onSelect={(selection) => { setSelectedSignal(selection); setActiveIndex(null) }}
        />
        {xTickIndices.map((index) => {
          const point = coordinates[index]
          return point ? (
            <text key={point.date} x={point.x} y={height - 12} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} fill="var(--text-soft)" fontSize="12">
              {dateLabel(point.date)}
            </text>
          ) : null
        })}
      </svg>
      {activePoint && (
        <div className="kline-hover-tooltip" style={activePoint.x < width / 2 ? { left: '8px' } : { right: '8px' }}>
          <strong>{activePoint.date}</strong>
          <span>开 {activePoint.open.toFixed(2)} · 高 {activePoint.high.toFixed(2)}</span>
          <span>低 {activePoint.low.toFixed(2)} · 收 {activePoint.close.toFixed(2)}</span>
          <span>TTM 股息率：{activePoint.value === null ? '—' : `${activePoint.value.toFixed(3)}%`}</span>
        </div>
      )}
      {selectedDetails && (
        <div className={`kline-signal-detail ${selectedDetails.signal === 'B' ? 'is-buy' : 'is-sell'}`} role="status">
          <div className="kline-signal-detail-copy">
            <strong>{selectedDetails.signal} · {selectedDetails.signal === 'B' ? '买入' : '卖出'}信号</strong>
            <span>日期：{selectedDetails.timestamp}</span>
            <span>对应 TTM 股息率：{selectedDetails.value.toFixed(3)}%</span>
          </div>
          <button type="button" onClick={() => setSelectedSignal(null)} aria-label="关闭信号详情">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
