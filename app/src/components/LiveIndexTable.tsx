import { ArrowUpRight } from 'lucide-react'
import { formatWeightDate } from '../lib/live'
import { formatYield, getYieldTone } from '../lib/valuation'
import type { IndexValuation, YieldMetric } from '../lib/valuation'
import type { LiveEstimate } from '../lib/live'
import type { ReactNode } from 'react'

interface LiveIndexTableProps {
  records: IndexValuation[]
  estimates: Record<string, LiveEstimate>
  metric: YieldMetric
  rankByCode: Map<string, number>
  updatedAt: string | null
  onSelect: (code: string) => void
  renderFavoriteButton: (record: IndexValuation) => ReactNode
}

function timeLabel(updatedAt: string | null): string {
  return updatedAt ? new Date(updatedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
}

export function LiveIndexTable({ records, estimates, metric, rankByCode, updatedAt, onSelect, renderFavoriteButton }: LiveIndexTableProps) {
  const maxYield = Math.max(1, ...Object.values(estimates).map((estimate) => estimate.value ?? 0))

  return (
    <>
      <div className="desktop-table-wrap">
        <table className="yield-table live-table">
          <thead>
            <tr>
              <th scope="col">排名</th>
              <th scope="col">指数名称</th>
              <th scope="col" className="numeric">估算股息率</th>
              <th scope="col">权重日期</th>
              <th scope="col" className="numeric">有效覆盖</th>
              <th scope="col">行情成分</th>
              <th scope="col">行情时间</th>
              <th scope="col"><span className="sr-only">操作</span></th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => {
              const estimate = estimates[record.code]
              const value = estimate?.value ?? null
              const rank = rankByCode.get(record.code) ?? 0
              return (
                <tr key={record.code} className={rank === 1 ? 'top-row' : ''}>
                  <td><span className={`rank-number ${rank <= 3 ? 'rank-top' : ''}`}>{String(rank).padStart(2, '0')}</span></td>
                  <td>
                    <button type="button" className="index-name-button" onClick={() => onSelect(record.code)} aria-label={`查看${record.name}持仓估算`}>
                      <span>{record.shortName}</span><small>{record.code} · {record.market}</small>
                    </button>
                  </td>
                  <td className="numeric yield-cell">
                    <strong className={`yield-${getYieldTone(record, metric, value)}`}>{formatYield(value)}</strong>
                    <span className="yield-bar" aria-hidden="true"><span style={{ transform: `scaleX(${value ? Math.max(0.025, value / maxYield) : 0})` }} /></span>
                  </td>
                  <td><span className="date-cell">{estimate ? formatWeightDate(estimate.weightDate) : '—'}</span></td>
                  <td className="numeric"><span className="coverage-cell">{estimate ? `${(estimate.coverage * 100).toFixed(1)}%` : '—'}</span></td>
                  <td><span className="date-cell">{estimate ? `${estimate.quoteCount} / ${estimate.constituentCount}` : '—'}</span></td>
                  <td><span className="date-cell">{timeLabel(updatedAt)}</span></td>
                  <td>
                    <div className="row-actions">
                      {renderFavoriteButton(record)}
                      <button type="button" className="icon-button" onClick={() => onSelect(record.code)} aria-label={`打开${record.name}持仓估算`} title="查看持仓估算"><ArrowUpRight size={18} aria-hidden="true" /></button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mobile-list">
        {records.map((record) => {
          const estimate = estimates[record.code]
          const rank = rankByCode.get(record.code) ?? 0
          return (
            <article className="mobile-index-card" key={record.code}>
              <div className="mobile-card-top">
                <span className={`rank-number ${rank <= 3 ? 'rank-top' : ''}`}>{String(rank).padStart(2, '0')}</span>
                <button type="button" className="index-name-button" onClick={() => onSelect(record.code)}>
                  <span>{record.shortName}</span><small>{record.code} · {record.market}</small>
                </button>
                {renderFavoriteButton(record)}
              </div>
              <div className="mobile-yield-row">
                <strong className={`yield-${getYieldTone(record, metric, estimate?.value ?? null)}`}>{formatYield(estimate?.value ?? null)}</strong>
                <span className="live-tag">LIVE</span>
              </div>
              <div className="mobile-card-bottom">
                <span>权重 {estimate ? formatWeightDate(estimate.weightDate) : '—'}</span>
                <span>覆盖 {estimate ? `${(estimate.coverage * 100).toFixed(1)}%` : '—'}</span>
                <button type="button" className="detail-link" onClick={() => onSelect(record.code)}>持仓估算<ArrowUpRight size={15} aria-hidden="true" /></button>
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
