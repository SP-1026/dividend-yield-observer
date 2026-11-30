import { useEffect, useRef, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { IndexKlineChart } from './IndexKlineChart'
import { LiveTrendChart } from './LiveTrendChart'
import { SignalAlertCenter } from './SignalAlertCenter'
import { YieldThresholdControls } from './YieldThresholdControls'
import { formatWeightDate } from '../lib/live'
import { formatYield, getYieldThresholds, getYieldTone } from '../lib/valuation'
import type { IndexValuation, YieldMetric, YieldThresholds } from '../lib/valuation'
import type { DailyEstimatePoint, IndexKlinePoint, LiveEstimate } from '../lib/live'
import type { EstimateHistoryPoint } from '../hooks/useLiveEstimates'
import type { SignalAlert } from '../lib/signal-alerts'

interface LiveDetailDialogProps {
  record: IndexValuation | null
  estimate: LiveEstimate | null
  metric: YieldMetric
  updatedAt: string | null
  history: EstimateHistoryPoint[]
  dailyPoints: DailyEstimatePoint[]
  dailyStatus: 'idle' | 'loading' | 'ready' | 'error'
  dailyProgress: { completed: number; total: number }
  klinePoints: IndexKlinePoint[]
  thresholdOverride?: YieldThresholds
  signalAlerts: SignalAlert[]
  onOpenSignal: (alert: SignalAlert) => void
  onDismissSignals: () => void
  onThresholdsChange: (code: string, thresholds: YieldThresholds | undefined) => void
  onClose: () => void
}

export function LiveDetailDialog({ record, estimate, metric, updatedAt, history, dailyPoints, dailyStatus, dailyProgress, klinePoints, thresholdOverride, signalAlerts, onOpenSignal, onDismissSignals, onThresholdsChange, onClose }: LiveDetailDialogProps) {
  const [trendRange, setTrendRange] = useState<'kline' | 'daily' | 'intraday'>('kline')
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (record && !dialog.open) dialog.showModal()
    if (!record && dialog.open) dialog.close()
  }, [record])

  const topConstituents = estimate
    ? [...estimate.constituents].sort((a, b) => b.weight - a.weight).slice(0, 10)
    : []
  const dailyTrendPoints = dailyPoints.slice(-20)
    .filter((point): point is DailyEstimatePoint & { value: number } => point.value !== null)
    .map((point) => ({ timestamp: point.date, value: point.value, coverage: point.coverage }))

  return (
    <dialog
      ref={dialogRef}
      className="detail-dialog live-detail-dialog"
      aria-labelledby="live-detail-title"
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
              <p className="dialog-code">{record.code} · {record.market} · 盘中估算</p>
              <h2 id="live-detail-title">{record.name}</h2>
              <p className="dialog-subtitle">
                官方权重日期 {estimate ? formatWeightDate(estimate.weightDate) : '—'} · 行情时间 {updatedAt ? new Date(updatedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—'}
              </p>
            </div>
            <button type="button" className="icon-button" onClick={onClose} aria-label="关闭持仓估算">
              <X size={21} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-metrics" aria-label="指数盘中估算概览">
            <div><span>盘中估算股息率</span><strong className={`yield-${getYieldTone(record, metric, estimate?.value ?? null)}`}>{formatYield(estimate?.value ?? null)}</strong></div>
            <div><span>有效权重覆盖</span><strong>{estimate ? `${(estimate.coverage * 100).toFixed(1)}%` : '—'}</strong></div>
            <div><span>行情成分</span><strong>{estimate ? `${estimate.quoteCount} / ${estimate.constituentCount}` : '—'}</strong></div>
          </div>

          <div className="formula-note">估算公式：Σ（官方成分权重 × 实时个股股息率）÷ 有效权重</div>

          <section className="live-trend-section" aria-label="盘中估算走势">
            <div className="live-trend-heading">
              <div className="trend-tabs" role="group" aria-label="走势周期">
                <button type="button" className={trendRange === 'kline' ? 'active' : ''} onClick={() => setTrendRange('kline')} aria-pressed={trendRange === 'kline'}>指数 K 线</button>
                <button type="button" className={trendRange === 'daily' ? 'active' : ''} onClick={() => setTrendRange('daily')} aria-pressed={trendRange === 'daily'}>近 20 日</button>
                <button type="button" className={trendRange === 'intraday' ? 'active' : ''} onClick={() => setTrendRange('intraday')} aria-pressed={trendRange === 'intraday'}>分钟走势</button>
              </div>
              <span>{trendRange === 'kline' ? `${klinePoints.length} 根 K 线` : trendRange === 'daily' ? `${dailyTrendPoints.length} / 20 个估值点` : `${history.length} / 500 个估值点`}</span>
            </div>
            {trendRange === 'kline' && (
              <YieldThresholdControls record={record} override={thresholdOverride} onChange={onThresholdsChange} />
            )}
            {trendRange === 'kline' ? (
              klinePoints.length ? <IndexKlineChart points={klinePoints} record={record} thresholds={thresholdOverride ?? getYieldThresholds(record)} /> : <div className="chart-empty">暂无指数 K 线数据。</div>
            ) : trendRange === 'daily' ? (
              dailyStatus === 'loading' ? (
                <div className="chart-empty">正在生成近 20 日估算走势（{dailyProgress.completed} / {dailyProgress.total || '—'}）</div>
              ) : dailyStatus === 'error' && !dailyTrendPoints.length ? (
                <div className="chart-empty">近 20 日估算历史暂时无法生成，请稍后重试。</div>
              ) : dailyTrendPoints.length ? (
                <LiveTrendChart points={dailyTrendPoints} name={record.name} variant="daily" />
              ) : (
                <div className="chart-empty">等待生成近 20 日估算历史。</div>
              )
            ) : (
              <LiveTrendChart points={history} name={record.name} />
            )}
            <p className="trend-caption">{trendRange === 'kline' ? 'K 线为 Wind／中证指数日行情；B/S 按近一年估算股息率阈值标记，信号状态变化时显示；中性区不标记。' : trendRange === 'daily' ? `按最新官方持仓、最新分红数据与不复权历史收盘价折算，不是中证官方历史曲线；个别交易日有效权重可能低于 100%，悬停可查看覆盖率。B/S 仅在指数 K 线中标记。${dailyStatus === 'error' ? ' 更新失败时保留最近快照。' : ''}` : '每分钟记录一次，仅保留当前浏览器中的最近 500 个完整估算点；B/S 仅在指数 K 线中标记。'}</p>
            {trendRange === 'kline' && <p className="signal-legend"><span className="signal-buy">B：高于买入阈值</span><span className="signal-sell">S：低于卖出阈值</span><span>仅为规则标记，不构成投资建议</span></p>}
          </section>

          {estimate ? (
            <div className="constituent-table-wrap">
              <table className="constituent-table">
                <thead>
                  <tr><th scope="col">前十大权重股</th><th scope="col" className="numeric">权重</th><th scope="col" className="numeric">最新价</th><th scope="col" className="numeric">股息率</th></tr>
                </thead>
                <tbody>
                  {topConstituents.map((item) => (
                    <tr key={`${item.market}.${item.quoteCode}`}>
                      <td><span>{item.name}</span><small>{item.quoteCode}</small></td>
                      <td className="numeric">{item.weight.toFixed(2)}%</td>
                      <td className="numeric">{item.price === null ? '—' : item.price.toFixed(2)}</td>
                      <td className="numeric">{formatYield(item.dividendYield)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="chart-empty">正在获取实时成分股行情…</div>
          )}

          <div className="dialog-footer">
            <p>估算使用中证官方持仓与东方财富个股行情。分红统计口径可能与中证官方估值不同，结果仅供盘中参考，不是官网实时官方值。</p>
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
