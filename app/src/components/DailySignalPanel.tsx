import { ArrowUpRight, BellRing, CalendarDays } from 'lucide-react'
import { shanghaiDateKey } from '../lib/signal-alerts'
import type { SignalAlert } from '../lib/signal-alerts'

interface DailySignalPanelProps {
  alerts: SignalAlert[]
  onOpen: (alert: SignalAlert) => void
}

export function DailySignalPanel({ alerts, onOpen }: DailySignalPanelProps) {
  return (
    <section className="daily-signal-panel" aria-labelledby="daily-signal-title">
      <div className="daily-signal-heading">
        <div>
          <BellRing size={19} aria-hidden="true" />
          <h2 id="daily-signal-title">今日 B / S 信号</h2>
        </div>
        <span>{shanghaiDateKey()}{alerts.length ? ` · ${alerts.length} 个信号` : ''}</span>
      </div>

      {alerts.length ? (
        <div className="daily-signal-list">
          {alerts.map((alert) => (
            <button
              type="button"
              key={alert.key}
              className={`daily-signal-item ${alert.signal === 'B' ? 'is-buy' : 'is-sell'}`}
              onClick={() => onOpen(alert)}
            >
              <span className="daily-signal-type">{alert.signal}</span>
              <span className="daily-signal-copy">
                <strong>{alert.indexName}</strong>
                <small>{alert.signal === 'B' ? '买入信号' : '卖出信号'} · {alert.date}</small>
              </span>
              <span className="daily-signal-value">{alert.value.toFixed(3)}%</span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <div className="daily-signal-empty">
          <CalendarDays size={22} aria-hidden="true" />
          <div>
            <strong>今日暂无新增 B／S 信号</strong>
            <p>当任意指数触发买入或卖出阈值时，会在这里逐条列出。</p>
          </div>
        </div>
      )}
      <p className="daily-signal-note">与 K 线使用相同阈值 · 点击信号可查看对应指数 K 线</p>
    </section>
  )
}
