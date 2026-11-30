import { useEffect, useRef, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { IndexKlineChart } from './IndexKlineChart'
import { SignalAlertCenter } from './SignalAlertCenter'
import { YieldHistoryChart } from './YieldHistoryChart'
import { YieldThresholdControls } from './YieldThresholdControls'
import { IndexWeightsPanel } from './IndexWeightsPanel'
import { useIndexWeights } from '../hooks/useIndexWeights'
import { formatDate, formatPp, formatYield, getYieldThresholds, getYieldTone, metricChange } from '../lib/valuation'
import type { IndexValuation, YieldMetric, YieldThresholds } from '../lib/valuation'
import type { IndexKlinePoint } from '../lib/live'
import type { SignalAlert } from '../lib/signal-alerts'

interface IndexDetailDialogProps {
  record: IndexValuation | null
  metric: YieldMetric
  klinePoints: IndexKlinePoint[]
  thresholdOverride?: YieldThresholds
  signalAlerts: SignalAlert[]
  onOpenSignal: (alert: SignalAlert) => void
  onDismissSignals: () => void
  onThresholdsChange: (code: string, thresholds: YieldThresholds | undefined) => void
  onClose: () => void
}

const CHART_WINDOWS = [
  { days: 126, label: '近 6 月' },
  { days: 250, label: '近 1 年' },
  { days: 750, label: '近 3 年' },
]

export function IndexDetailDialog({ record, metric, klinePoints, thresholdOverride, signalAlerts, onOpenSignal, onDismissSignals, onThresholdsChange, onClose }: IndexDetailDialogProps) {
  const [chartMode, setChartMode] = useState<'kline' | 'yield'>('kline')
  const [windowSize, setWindowSize] = useState(250)
  const [windowStart, setWindowStart] = useState(0)
  const { data: indexWeights, status: weightsStatus, error: weightsError } = useIndexWeights(record?.code ?? null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const maxWindowStart = Math.max(0, klinePoints.length - windowSize)
  const visibleKlinePoints = klinePoints.slice(windowStart, windowStart + windowSize)
  const yieldPoints = visibleKlinePoints.map((point) => ({
    date: point.date,
    dividendYield1: point.value,
    dividendYield2: point.value,
  }))

  useEffect(() => {
    setWindowStart(maxWindowStart)
  }, [maxWindowStart])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (record && !dialog.open) dialog.showModal()
    if (!record && dialog.open) dialog.close()
  }, [record])

  return (
    <dialog
      ref={dialogRef}
      className="detail-dialog"
      aria-labelledby="detail-title"
      onClose={onClose}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {record && (
        <div className="dialog-panel">
          <div className="dialog-heading">
            <div>
              <p className="dialog-code">{record.code} · {record.market}</p>
              <h2 id="detail-title">{record.name}</h2>
              <p className="dialog-subtitle">最近 {record.history.length} 个 TTM 估值日 · {formatDate(record.latestDate)}更新</p>
            </div>
            <button type="button" className="icon-button" onClick={onClose} aria-label="关闭指数详情">
              <X size={21} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-metrics" aria-label="指数股息率概览">
            <div><span>最新股息率</span><strong className={`yield-${getYieldTone(record, metric)}`}>{formatYield(record[metric])}</strong></div>
            <div><span>较上一估值日</span><strong>{formatPp(metricChange(record, metric))}</strong></div>
            <div><span>近 20 日变动</span><strong>{formatPp(metricChange(record, metric, 19))}</strong></div>
          </div>

          <div className="live-trend-heading">
            <div className="trend-tabs" role="group" aria-label="图表类型">
              <button type="button" className={chartMode === 'kline' ? 'active' : ''} onClick={() => setChartMode('kline')} aria-pressed={chartMode === 'kline'}>指数 K 线</button>
              <button type="button" className={chartMode === 'yield' ? 'active' : ''} onClick={() => setChartMode('yield')} aria-pressed={chartMode === 'yield'}>股息率走势</button>
            </div>
            <span>{visibleKlinePoints.length} / {klinePoints.length} 个交易日</span>
          </div>
          <div className="chart-range-controls">
            <div className="trend-tabs" role="group" aria-label="图表时间跨度">
              {CHART_WINDOWS.map((option) => (
                <button key={option.days} type="button" className={windowSize === option.days ? 'active' : ''} onClick={() => setWindowSize(option.days)} aria-pressed={windowSize === option.days}>
                  {option.label}
                </button>
              ))}
            </div>
            <label className="chart-range-slider">
              <span>滑动查看</span>
              <input
                type="range"
                min="0"
                max={maxWindowStart}
                value={Math.min(windowStart, maxWindowStart)}
                onChange={(event) => setWindowStart(Number(event.target.value))}
                disabled={!maxWindowStart}
                aria-label="图表时间窗口起点"
              />
            </label>
            <span className="chart-range-dates">{visibleKlinePoints[0]?.date ?? '—'} 至 {visibleKlinePoints.at(-1)?.date ?? '—'}</span>
          </div>
          <YieldThresholdControls record={record} override={thresholdOverride} onChange={onThresholdsChange} />
          <div className="detail-chart">
            {chartMode === 'kline' ? (
              visibleKlinePoints.length ? <IndexKlineChart points={visibleKlinePoints} record={record} thresholds={thresholdOverride ?? getYieldThresholds(record)} /> : <div className="chart-empty">暂无指数 K 线数据</div>
            ) : (
              <YieldHistoryChart points={yieldPoints} metric={metric} name={record.name} record={record} thresholds={thresholdOverride ?? getYieldThresholds(record)} />
            )}
          </div>
          <p className="trend-caption">保留近三年数据，可切换时间跨度并拖动起点；K 线与股息率走势共用同一时间窗口，收盘点位与 Excel 同源。B/S 按同源 TTM 股息率阈值标记，中性区不标记。</p>
          <p className="signal-legend"><span className="signal-buy">B：高于买入阈值</span><span className="signal-sell">S：低于卖出阈值</span><span>仅为规则标记，不构成投资建议</span></p>

          <IndexWeightsPanel data={indexWeights} status={weightsStatus} error={weightsError} />

          <div className="dialog-footer">
            <p>当前口径：TTM／总市值，与 Excel 回测一致；H11140 使用相同的 240 日全收益代理。变动单位为百分点（pct）。</p>
            <a href={`https://www.csindex.com.cn/zh-CN/indices/index-detail/${record.code}`} target="_blank" rel="noreferrer" className="text-link">
              查看中证指数官方页面 <ExternalLink size={16} aria-hidden="true" />
            </a>
          </div>
          <SignalAlertCenter alerts={signalAlerts} onOpen={onOpenSignal} onDismiss={onDismissSignals} />
        </div>
      )}
    </dialog>
  )
}
