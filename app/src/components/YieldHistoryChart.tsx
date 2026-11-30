import { useState } from 'react'
import { X } from 'lucide-react'
import { useChartPointInspection } from '../hooks/useChartPointInspection'
import { formatDate, getYieldSignal } from '../lib/valuation'
import type { IndexValuation, YieldMetric, YieldPoint, YieldThresholds } from '../lib/valuation'
import { YieldSignalMarkers } from './YieldSignalMarkers'
import type { YieldSignalSelection } from './YieldSignalMarkers'

interface YieldHistoryChartProps {
  points: YieldPoint[]
  metric: YieldMetric
  name: string
  record: IndexValuation
  thresholds: YieldThresholds
}

export function YieldHistoryChart({ points, metric, name, record, thresholds }: YieldHistoryChartProps) {
  const [selectedSignal, setSelectedSignal] = useState<YieldSignalSelection | null>(null)
  const data = points
    .map((point) => ({ date: point.date, value: point[metric] }))
    .filter((point): point is { date: string; value: number } => point.value !== null)
  const width = 760
  const height = 280
  const margin = { top: 40, right: 18, bottom: 48, left: 52 }
  const innerWidth = width - margin.left - margin.right
  const innerHeight = height - margin.top - margin.bottom
  const { activeIndex, selectedIndex, clearSelection, interactionProps } = useChartPointInspection({
    count: data.length,
    width,
    innerWidth,
    marginLeft: margin.left,
  })
  if (data.length < 2) return <div className="chart-empty">当前口径暂无足够的历史数据</div>

  const values = data.map((point) => point.value)
  const rawMin = Math.min(...values)
  const rawMax = Math.max(...values)
  const padding = Math.max((rawMax - rawMin) * 0.14, 0.08)
  const min = rawMin - padding
  const max = rawMax + padding
  const range = max - min || 0.01
  const coordinates = data.map((point, index) => ({
    ...point,
    x: margin.left + (index / (data.length - 1)) * innerWidth,
    y: margin.top + ((max - point.value) / range) * innerHeight,
  }))
  const linePath = coordinates.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')
  const baseline = margin.top + innerHeight
  const areaPath = `${linePath} L ${coordinates.at(-1)?.x ?? 0} ${baseline} L ${coordinates[0]?.x ?? 0} ${baseline} Z`
  const yTicks = Array.from({ length: 4 }, (_, index) => min + (range * index) / 3).reverse()
  const xTickIndices = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])]
  const lastPoint = coordinates.at(-1)
  const activePoint = activeIndex === null ? null : coordinates[activeIndex] ?? null
  const selectedPoint = selectedIndex === null ? null : coordinates[selectedIndex] ?? null
  const selectedSignalPoint = selectedSignal ? coordinates.find((point) => point.date === selectedSignal.timestamp) : null
  const selectedDetails = selectedSignal && selectedSignalPoint && getYieldSignal(record, selectedSignalPoint.value, thresholds) === selectedSignal.signal
    ? { ...selectedSignal, value: selectedSignalPoint.value }
    : null

  return (
    <div className="history-point-wrap">
      <svg
        className="history-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${name}最近${data.length}个估值日股息率走势，点击、滑动或用左右方向键查看每日股息率`}
        tabIndex={0}
        {...interactionProps}
        onPointerDown={(event) => { setSelectedSignal(null); interactionProps.onPointerDown(event) }}
      >
        {yTicks.map((tick) => {
          const y = margin.top + ((max - tick) / range) * innerHeight
          return (
            <g key={tick}>
              <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="var(--chart-grid)" />
              <text x={margin.left - 10} y={y + 4} textAnchor="end" fill="var(--text-soft)" fontSize="12">{tick.toFixed(1)}%</text>
            </g>
          )
        })}
        <path d={areaPath} fill="var(--accent)" opacity="0.07" />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {activePoint && (
          <g pointerEvents="none">
            <line x1={activePoint.x} x2={activePoint.x} y1={margin.top} y2={height - margin.bottom} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="5 4" />
            <circle cx={activePoint.x} cy={activePoint.y} r="5" fill="var(--accent)" stroke="var(--surface-raised)" strokeWidth="2" />
          </g>
        )}
        {coordinates.map((point) => (
          <g key={point.date}>
            <circle cx={point.x} cy={point.y} r="8" fill="transparent">
              <title>{`${point.date}：${point.value.toFixed(2)}%`}</title>
            </circle>
            <circle cx={point.x} cy={point.y} r="2.2" fill="var(--surface-raised)" stroke="var(--accent)" strokeWidth="1.4" />
          </g>
        ))}
        <YieldSignalMarkers
          points={coordinates.map((point) => ({
            timestamp: point.date,
            x: point.x,
            y: point.y,
            high: point.y,
            low: point.y,
            value: point.value,
          }))}
          record={record}
          thresholds={thresholds}
          crossingsOnly
          onSelect={(selection) => { clearSelection(); setSelectedSignal(selection) }}
        />
        {lastPoint && <circle cx={lastPoint.x} cy={lastPoint.y} r="4.5" fill="var(--accent)" />}
        {selectedPoint && <circle cx={selectedPoint.x} cy={selectedPoint.y} r="7" fill="none" stroke="var(--accent)" strokeWidth="2" pointerEvents="none" />}
        {xTickIndices.map((index) => {
          const point = coordinates[index]
          return point ? (
            <text key={point.date} x={point.x} y={height - 10} textAnchor={index === 0 ? 'start' : index === data.length - 1 ? 'end' : 'middle'} fill="var(--text-soft)" fontSize="12">
              {formatDate(point.date)}
            </text>
          ) : null
        })}
      </svg>
      {activePoint && (
        <div className="kline-hover-tooltip" style={activePoint.x < width / 2 ? { left: '8px' } : { right: '8px' }}>
          <strong>{activePoint.date}</strong>
          <span>TTM 股息率：{activePoint.value.toFixed(2)}%</span>
        </div>
      )}
      {selectedPoint && !selectedDetails && (
        <div className="kline-signal-detail history-point-detail" role="status">
          <div className="kline-signal-detail-copy">
            <strong>{selectedPoint.date}</strong>
            <span>TTM 股息率：{selectedPoint.value.toFixed(2)}%</span>
            <small>TTM／总市值 · 与 Excel 回测同源</small>
          </div>
          <button type="button" onClick={clearSelection} aria-label="关闭股息率详情">
            <X size={16} aria-hidden="true" />
          </button>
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
