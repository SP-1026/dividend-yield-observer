import { ExternalLink, RefreshCw } from 'lucide-react'
import type { IndexWeights } from '../lib/index-weights'
import type { IndexWeightsStatus } from '../hooks/useIndexWeights'

interface IndexWeightsPanelProps {
  data: IndexWeights | null
  status: IndexWeightsStatus
  error: string
}

const COLORS = ['#d5a021', '#d0664f', '#65a9c9', '#8bbf7a', '#8b7bb8', '#4f9d8b', '#c085a8', '#b7835a', '#6f8d4a', '#7b8f9f', '#e8c547', '#9d6b68']

export function IndexWeightsPanel({ data, status, error }: IndexWeightsPanelProps) {
  if (!data) {
    return (
      <section className="index-weights-panel" aria-label="指数持仓与行业占比">
        <div className="chart-empty">{status === 'error' ? `中证持仓数据加载失败：${error}` : '正在加载中证每日持仓与行业分类…'}</div>
      </section>
    )
  }

  const slices = data.industries.map((item, index) => ({
    ...item,
    offset: data.industries.slice(0, index).reduce((sum, entry) => sum + entry.pct, 0),
  }))
  const industryDescription = data.industries.map((item) => `${item.name}${item.pct.toFixed(2)}%`).join('，')

  return (
    <section className="index-weights-panel" aria-labelledby="index-weights-title">
      <div className="index-weights-heading">
        <div>
          <h3 id="index-weights-title">前十大持仓与行业占比</h3>
          <p>中证每日持仓 · {data.weightDate} · CICS 一级行业</p>
        </div>
        <span>前十大合计 {data.top10Weight.toFixed(2)}%</span>
      </div>
      {status === 'loading' && <p className="index-weights-status"><RefreshCw size={13} aria-hidden="true" />正在更新中证持仓</p>}
      {status === 'error' && <p className="index-weights-status is-error">更新失败，显示最近持仓快照：{error}</p>}
      <div className="index-weights-content">
        <div className="constituent-table-wrap">
          <table className="constituent-table">
            <thead>
              <tr><th scope="col">排名 / 股票</th><th scope="col">行业</th><th scope="col" className="numeric">权重</th></tr>
            </thead>
            <tbody>
              {data.topConstituents.map((item, index) => (
                <tr key={item.code}>
                  <td><span className="constituent-equity"><b>{index + 1}</b><span>{item.name}<small>{item.code}</small></span></span></td>
                  <td><span className="constituent-industry">{item.industry}</span></td>
                  <td className="numeric">{item.weight.toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="industry-chart-wrap">
          <svg className="industry-pie" viewBox="0 0 180 180" role="img" aria-label={`行业占比：${industryDescription}`}>
            <circle cx="90" cy="90" r="60" fill="none" stroke="var(--line)" strokeWidth="2" />
            {slices.map((item, index) => {
              return (
                <circle
                  key={item.name}
                  cx="90"
                  cy="90"
                  r="60"
                  fill="none"
                  stroke={COLORS[index % COLORS.length]}
                  strokeWidth="28"
                  pathLength="100"
                  strokeDasharray={`${item.pct} ${100 - item.pct}`}
                  strokeDashoffset={-item.offset}
                  transform="rotate(-90 90 90)"
                >
                  <title>{`${item.name}：${item.pct.toFixed(2)}%`}</title>
                </circle>
              )
            })}
            <text x="90" y="84" textAnchor="middle" className="industry-pie-title">行业占比</text>
            <text x="90" y="105" textAnchor="middle" className="industry-pie-subtitle">CICS L1</text>
          </svg>
          <div className="industry-legend">
            {data.industries.map((item, index) => (
              <div key={item.name} className="industry-legend-item">
                <span className="industry-legend-color" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                <span>{item.name}</span>
                <strong>{item.pct.toFixed(2)}%</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="index-weights-source">
        <span>权重合计 {data.totalWeight.toFixed(2)}%，行业占比按合计权重归一化。</span>
        <a href={data.sourceUrl} target="_blank" rel="noreferrer" className="text-link">中证每日持仓文件 <ExternalLink size={13} aria-hidden="true" /></a>
      </div>
    </section>
  )
}
