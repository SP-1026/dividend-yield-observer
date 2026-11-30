import { ArrowUpRight, BellRing, X } from 'lucide-react'
import type { SignalAlert } from '../lib/signal-alerts'

interface SignalAlertCenterProps {
  alerts: SignalAlert[]
  onOpen: (alert: SignalAlert) => void
  onDismiss: () => void
}

export function SignalAlertCenter({ alerts, onOpen, onDismiss }: SignalAlertCenterProps) {
  if (!alerts.length) return null
  return (
    <aside className="signal-notification" role="alert" aria-label="今日新增 B/S 信号提醒">
      <div className="signal-notification-heading">
        <BellRing size={18} aria-hidden="true" />
        <strong>今日新增 {alerts.length} 个信号</strong>
        <button type="button" onClick={onDismiss} aria-label="关闭信号提醒">
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="signal-notification-list">
        {alerts.map((alert) => (
          <button
            type="button"
            key={alert.key}
            className={`signal-notice ${alert.signal === 'B' ? 'is-buy' : 'is-sell'}`}
            onClick={() => onOpen(alert)}
          >
            <span className="signal-notice-type">{alert.signal}</span>
            <span className="signal-notice-copy">
              <strong>{alert.indexName}</strong>
              <small>{alert.date} · {alert.signal === 'B' ? '买入' : '卖出'}信号</small>
              <small>对应 TTM 股息率 {alert.value.toFixed(3)}%</small>
            </span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </button>
        ))}
      </div>
      <p>点击查看指数 K 线 · 同一信号仅提醒一次</p>
    </aside>
  )
}
