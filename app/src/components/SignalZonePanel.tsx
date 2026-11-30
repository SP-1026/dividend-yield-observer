import { ArrowUpRight, ListFilter } from 'lucide-react'
import { getYieldSignal, getYieldThresholds, metricValue } from '../lib/valuation'
import type { IndexValuation, YieldMetric, YieldThresholds } from '../lib/valuation'

interface SignalZonePanelProps {
  records: IndexValuation[]
  metric: YieldMetric
  thresholdOverrides: Record<string, YieldThresholds>
  onOpen: (code: string) => void
}

interface ZoneEntry {
  code: string
  name: string
  shortName: string
  latestDate: string
  value: number
  buy: number
  sell: number
  signal: 'B' | 'S'
}

export function SignalZonePanel({ records, metric, thresholdOverrides, onOpen }: SignalZonePanelProps) {
  const entries = records.flatMap((record): ZoneEntry[] => {
    const value = metricValue(record, metric)
    const thresholds = thresholdOverrides[record.code] ?? getYieldThresholds(record)
    const signal = getYieldSignal(record, value, thresholds)
    if (!signal || value === null) return []
    return [{
      code: record.code,
      name: record.name,
      shortName: record.shortName,
      latestDate: record.latestDate,
      value,
      ...thresholds,
      signal,
    }]
  })
  const buyEntries = entries.filter((entry) => entry.signal === 'B').sort((a, b) => b.value - a.value)
  const sellEntries = entries.filter((entry) => entry.signal === 'S').sort((a, b) => a.value - b.value)

  const renderGroup = (signal: 'B' | 'S', group: ZoneEntry[]) => (
    <div className={`signal-zone-group ${signal === 'B' ? 'is-buy' : 'is-sell'}`}>
      <div className="signal-zone-group-heading">
        <strong>{signal} {signal === 'B' ? '买入区间' : '卖出区间'}</strong>
        <span>{group.length} 只</span>
      </div>
      <p>{signal === 'B' ? '最新股息率高于各自买入线' : '最新股息率低于各自卖出线'}</p>
      <div className="signal-zone-list">
        {group.length ? group.map((entry) => (
          <button
            type="button"
            key={entry.code}
            className="signal-zone-item"
            onClick={() => onOpen(entry.code)}
            aria-label={`查看${entry.name}详情，当前股息率 ${entry.value.toFixed(2)}%`}
          >
            <span className="signal-zone-type">{signal}</span>
            <span className="signal-zone-copy">
              <strong>{entry.shortName}</strong>
              <small>{entry.code} · {entry.latestDate}</small>
            </span>
            <span className="signal-zone-value">
              <strong>{entry.value.toFixed(2)}%</strong>
              <small>{signal === 'B' ? `> ${entry.buy}%` : `< ${entry.sell}%`}</small>
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        )) : <span className="signal-zone-empty">暂无指数</span>}
      </div>
    </div>
  )

  return (
    <section className="signal-zone-panel" aria-labelledby="signal-zone-title">
      <div className="daily-signal-heading">
        <div>
          <ListFilter size={19} aria-hidden="true" />
          <h2 id="signal-zone-title">当前处于 B / S 区间的指数</h2>
        </div>
        <span>B {buyEntries.length} · S {sellEntries.length}</span>
      </div>
      <div className="signal-zone-columns">
        {renderGroup('B', buyEntries)}
        {renderGroup('S', sellEntries)}
      </div>
      <p className="daily-signal-note">按各指数最新估值日数据与当前阈值判断，不代表今日新触发；点击可查看对应 K 线。</p>
    </section>
  )
}
