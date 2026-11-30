import { useState } from 'react'
import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import { getYieldThresholds } from '../lib/valuation'
import type { IndexValuation, YieldThresholds } from '../lib/valuation'

interface YieldThresholdControlsProps {
  record: IndexValuation
  override?: YieldThresholds
  onChange: (code: string, thresholds: YieldThresholds | undefined) => void
}

export function YieldThresholdControls({ record, override, onChange }: YieldThresholdControlsProps) {
  const defaults = getYieldThresholds(record)
  const current = override ?? defaults
  const [buyDraft, setBuyDraft] = useState(String(current.buy))
  const [sellDraft, setSellDraft] = useState(String(current.sell))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const apply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const buy = Number(buyDraft)
    const sell = Number(sellDraft)
    if (!buyDraft.trim() || !sellDraft.trim() || !Number.isFinite(buy) || !Number.isFinite(sell) || buy <= 0 || sell <= 0) {
      setError('请输入大于 0 的有效股息率。')
      setMessage('')
      return
    }
    if (buy <= sell) {
      setError('B 买入线必须高于 S 卖出线。')
      setMessage('')
      return
    }
    onChange(record.code, { buy, sell })
    setError('')
    setMessage('已应用并保存到当前浏览器。')
  }

  const reset = () => {
    onChange(record.code, undefined)
    setBuyDraft(String(defaults.buy))
    setSellDraft(String(defaults.sell))
    setError('')
    setMessage('已恢复最优回测阈值。')
  }

  return (
    <form className="yield-threshold-controls" onSubmit={apply} noValidate>
      <div className="threshold-control-title">
        <SlidersHorizontal size={16} aria-hidden="true" />
        <strong>自定义 K 线信号</strong>
        <small>仅影响当前指数</small>
      </div>
      <label className="threshold-field">
        <span>B 买入线（高于）</span>
        <span className="threshold-input-wrap">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.001"
            value={buyDraft}
            aria-label="B 买入股息率"
            onChange={(event) => { setBuyDraft(event.target.value); setError(''); setMessage('') }}
          />
          <span>%</span>
        </span>
      </label>
      <label className="threshold-field">
        <span>S 卖出线（低于）</span>
        <span className="threshold-input-wrap">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.001"
            value={sellDraft}
            aria-label="S 卖出股息率"
            onChange={(event) => { setSellDraft(event.target.value); setError(''); setMessage('') }}
          />
          <span>%</span>
        </span>
      </label>
      <button type="submit" className="threshold-apply">应用阈值</button>
      <button type="button" className="threshold-reset" onClick={reset}>
        <RotateCcw size={14} aria-hidden="true" />恢复默认
      </button>
      <p className={`threshold-feedback ${error ? 'is-error' : ''}`} role={error ? 'alert' : 'status'}>
        {error || message || `当前：股息率 > ${current.buy}% 显示 B，< ${current.sell}% 显示 S。`}
      </p>
    </form>
  )
}
