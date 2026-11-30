import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Clock3,
  Database,
  Check,
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Search,
  SearchX,
  Star,
  WifiOff,
} from 'lucide-react'
import { DailySignalPanel } from './components/DailySignalPanel'
import { IndexDetailDialog } from './components/IndexDetailDialog'
import { LiveDetailDialog } from './components/LiveDetailDialog'
import { LiveIndexTable } from './components/LiveIndexTable'
import { SignalAlertCenter } from './components/SignalAlertCenter'
import { SignalZonePanel } from './components/SignalZonePanel'
import { Sparkline } from './components/Sparkline'
import { useDividendData } from './hooks/useDividendData'
import { useLiveEstimates } from './hooks/useLiveEstimates'
import { useYieldThresholdOverrides } from './hooks/useYieldThresholdOverrides'
import {
  formatDate,
  formatPp,
  formatYield,
  getYieldTone,
  metricChange,
  metricHistory,
  metricValue,
} from './lib/valuation'
import { findDailySignalEvents } from './lib/signal-alerts'
import type { SignalAlert } from './lib/signal-alerts'
import type { IndexValuation, YieldMetric } from './lib/valuation'

const FILTERS = ['全部', 'A股', '港股', '低波', '央企国企', '已关注'] as const
type Filter = typeof FILTERS[number]
type SortMode = 'yield-desc' | 'yield-asc' | 'change-desc' | 'change-asc'
const FAVORITES_KEY = 'dividend-index-favorites-v1'
const SIGNAL_ALERTS_KEY = 'dividend-index-seen-signals-v1'

function loadFavorites(): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? '[]')
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
  } catch {
    return new Set()
  }
}

function loadSeenSignalAlerts(): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SIGNAL_ALERTS_KEY) ?? '[]')
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
  } catch {
    return new Set()
  }
}

function ChangeValue({ value }: { value: number | null }) {
  return (
    <span className={`change-value ${value !== null && value > 0 ? 'positive' : value !== null && value < 0 ? 'negative' : ''}`}>
      {value !== null && value > 0 ? <ArrowUp size={14} aria-hidden="true" /> : value !== null && value < 0 ? <ArrowDown size={14} aria-hidden="true" /> : null}
      {formatPp(value)}
    </span>
  )
}

function App() {
  const { records, status, failedCodes, lastAttempt, refresh } = useDividendData()
  const [metric] = useState<YieldMetric>('dividendYield2')
  const [viewMode] = useState<'official' | 'live'>('official')
  const { estimates, history, dailyHistory, dailyStatus, dailyProgress, status: liveStatus, updatedAt: liveUpdatedAt, warning: liveWarning, refresh: refreshLive } = useLiveEstimates(viewMode === 'live')
  const { thresholdOverrides, changeThresholds } = useYieldThresholdOverrides()
  const [filter, setFilter] = useState<Filter>('全部')
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('yield-desc')
  const [favorites, setFavorites] = useState<Set<string>>(loadFavorites)
  const [selectedCode, setSelectedCode] = useState<string | null>(null)
  const [exportMessage, setExportMessage] = useState('')
  const [dismissedSignalKeys, setDismissedSignalKeys] = useState<Set<string>>(new Set())
  const [seenSignalAlerts] = useState<Set<string>>(loadSeenSignalAlerts)
  const alignedKlineHistory = useMemo(
    () => Object.fromEntries(records.map((record) => [record.code, record.kline ?? []])),
    [records],
  )

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]))
    } catch {
      // Favorites remain available for this session if storage is blocked.
    }
  }, [favorites])

  useEffect(() => {
    if (!exportMessage) return
    const timer = window.setTimeout(() => setExportMessage(''), 3500)
    return () => window.clearTimeout(timer)
  }, [exportMessage])

  const displayValue = useCallback((record: IndexValuation): number | null => {
    return viewMode === 'live' ? estimates[record.code]?.value ?? null : metricValue(record, metric)
  }, [viewMode, estimates, metric])
  const rankedRecords = useMemo(() => [...records].sort((a, b) =>
    (displayValue(b) ?? -Infinity) - (displayValue(a) ?? -Infinity),
  ), [records, displayValue])
  const rankByCode = useMemo(() => new Map(rankedRecords.map((record, index) => [record.code, index + 1])), [rankedRecords])
  const validYields = useMemo(() => records
    .map(displayValue)
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b), [records, displayValue])
  const topRecord = rankedRecords.find((record) => displayValue(record) !== null) ?? null
  const medianYield = validYields.length
    ? validYields.length % 2
      ? validYields[Math.floor(validYields.length / 2)]
      : (validYields[validYields.length / 2 - 1] + validYields[validYields.length / 2]) / 2
    : null
  const maxYield = validYields.at(-1) ?? 1
  const latestDate = records.map((record) => record.latestDate).sort().at(-1) ?? '—'

  const visibleRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const filtered = records.filter((record) => {
      const matchesQuery = !normalizedQuery || [record.name, record.shortName, record.officialName, record.code]
        .some((value) => value.toLowerCase().includes(normalizedQuery))
      const matchesFilter = filter === '全部'
        || (filter === '已关注' ? favorites.has(record.code) : false)
        || (filter === 'A股' || filter === '港股' ? record.market === filter : record.tags.includes(filter))
      return matchesQuery && matchesFilter
    })
    return filtered.sort((a, b) => {
      if (sortMode === 'yield-asc') return (displayValue(a) ?? Infinity) - (displayValue(b) ?? Infinity)
      if (sortMode === 'change-desc') return (metricChange(b, metric) ?? -Infinity) - (metricChange(a, metric) ?? -Infinity)
      if (sortMode === 'change-asc') return (metricChange(a, metric) ?? Infinity) - (metricChange(b, metric) ?? Infinity)
      return (displayValue(b) ?? -Infinity) - (displayValue(a) ?? -Infinity)
    })
  }, [records, query, filter, favorites, sortMode, metric, displayValue])

  const dailySignalEvents = useMemo(
    () => findDailySignalEvents(records, alignedKlineHistory, thresholdOverrides),
    [records, alignedKlineHistory, thresholdOverrides],
  )
  const newSignalAlerts = useMemo(
    () => dailySignalEvents.filter((alert) => !seenSignalAlerts.has(alert.key)),
    [dailySignalEvents, seenSignalAlerts],
  )

  useEffect(() => {
    if (!newSignalAlerts.length) return
    newSignalAlerts.forEach((alert) => seenSignalAlerts.add(alert.key))
    try {
      localStorage.setItem(SIGNAL_ALERTS_KEY, JSON.stringify([...seenSignalAlerts]))
    } catch {
      // The current session still deduplicates alerts when storage is blocked.
    }
  }, [newSignalAlerts, seenSignalAlerts])

  const visibleSignalAlerts = newSignalAlerts.filter((alert) => !dismissedSignalKeys.has(alert.key))
  const dismissSignalAlerts = () => {
    setDismissedSignalKeys((current) => new Set([...current, ...visibleSignalAlerts.map((alert) => alert.key)]))
  }
  const openSignalAlert = (alert: SignalAlert) => {
    setSelectedCode(alert.code)
    setDismissedSignalKeys((current) => new Set([...current, alert.key]))
  }

  const selectedRecord = records.find((record) => record.code === selectedCode) ?? null
  const selectedLiveEstimate = selectedRecord ? estimates[selectedRecord.code] ?? null : null
  const metricLabel = 'TTM／总市值'
  const isRefreshing = viewMode === 'live' ? liveStatus === 'refreshing' : status === 'refreshing'
  const statusClass = viewMode === 'live' ? (liveStatus === 'error' ? 'offline' : liveStatus) : status
  const lastCheckTime = viewMode === 'live' ? liveUpdatedAt : lastAttempt
  const statusText = viewMode === 'live'
    ? liveStatus === 'refreshing'
      ? '正在更新实时行情'
      : liveStatus === 'live'
        ? '实时估算已同步'
        : liveStatus === 'error'
          ? '估算显示最近快照'
          : '等待实时行情'
    : isRefreshing
      ? '正在检查官方更新'
      : status === 'live'
        ? 'TTM 数据已同步'
        : status === 'partial'
          ? `${failedCodes.length} 只暂未更新`
          : status === 'offline'
            ? '当前显示最近快照'
            : '等待检查更新'

  function toggleFavorite(code: string) {
    setFavorites((current) => {
      const next = new Set(current)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  function resetFilters() {
    setQuery('')
    setFilter('全部')
  }

  function exportCsv() {
    const header = viewMode === 'live'
      ? ['指数代码', '指数名称', '官方简称', '权重日期', '估算股息率_pct', '有效覆盖_pct', '行情成分数', '行情更新时间']
      : ['指数代码', '指数名称', '官方简称', '估值日期', '滚动股息率_TTM_pct', '日变动_pct', '近20日变动_pct']
    const rows = visibleRecords.map((record) => {
      if (viewMode === 'live') {
        const estimate = estimates[record.code]
        return [
          record.code,
          record.name,
          record.officialName,
          estimate?.weightDate ?? '',
          estimate?.value?.toFixed(4) ?? '',
          estimate ? (estimate.coverage * 100).toFixed(2) : '',
          estimate ? `${estimate.quoteCount}/${estimate.constituentCount}` : '',
          liveUpdatedAt ?? '',
        ]
      }
      return [
        record.code,
        record.name,
        record.officialName,
        record.latestDate,
        record.dividendYield2?.toFixed(4) ?? '',
        metricChange(record, metric)?.toFixed(2) ?? '',
        metricChange(record, metric, 19)?.toFixed(2) ?? '',
      ]
    })
    const escape = (value: string) => `"${value.replaceAll('"', '""')}"`
    const csv = `\uFEFF${[header, ...rows].map((row) => row.map(escape).join(',')).join('\r\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = viewMode === 'live'
      ? `红利指数盘中估算_${liveUpdatedAt?.slice(0, 10).replaceAll('-', '') ?? 'snapshot'}.csv`
      : `红利指数股息率_${latestDate.replaceAll('-', '')}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    setExportMessage(`已导出 ${visibleRecords.length} 只指数`)
  }

  function renderFavoriteButton(record: IndexValuation) {
    const active = favorites.has(record.code)
    return (
      <button
        type="button"
        className={`icon-button favorite-button ${active ? 'is-favorite' : ''}`}
        onClick={() => toggleFavorite(record.code)}
        aria-label={active ? `取消关注${record.name}` : `关注${record.name}`}
        aria-pressed={active}
        title={active ? '取消关注' : '加入关注'}
      >
        <Star size={18} fill={active ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="返回页面顶部">
          <span className="brand-mark" aria-hidden="true">D</span>
          <span>DIVIDEND<br />OBSERVER</span>
        </a>
        <nav className="header-nav" aria-label="页面导航">
          <a href="#ranking">指数榜单</a>
          <a href="#methodology">口径说明</a>
        </nav>
        <div className={`live-badge status-${statusClass}`} role="status">
          <span className="status-dot" aria-hidden="true" />
          {statusText}
        </div>
      </header>

      <main id="top">
        <section className="hero-section" aria-labelledby="page-title">
          <div className="hero-copy">
            <p className="hero-overline">21 INDICES · TTM DIVIDEND YIELD</p>
            <h1 id="page-title">红利指数<br /><em>股息率观察</em></h1>
            <p className="hero-description">把不同红利策略放在同一把尺上。追踪 TTM 股息率、估值日变化与近 20 日趋势，找到真正的现金回报。</p>
          </div>
          <div className="hero-side">
            <div className="data-stamp">
              <Database size={20} aria-hidden="true" />
              <span>{viewMode === 'live' ? '盘中估算 · 实时行情' : 'TTM 滚动股息率 · 与回测同源'}</span>
              <strong>{viewMode === 'live' ? (liveUpdatedAt ? new Date(liveUpdatedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—') : latestDate === '—' ? '—' : formatDate(latestDate)}</strong>
              <small>{viewMode === 'live' ? '每 60 秒更新 · 官方持仓加权' : '日频更新 · 每 5 分钟自动检查'}</small>
            </div>
            <button type="button" className="primary-button" onClick={() => viewMode === 'live' ? void refreshLive() : void refresh()} disabled={isRefreshing}>
              {isRefreshing ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <RefreshCw size={18} aria-hidden="true" />}
              {isRefreshing ? '正在更新' : '立即更新'}
            </button>
            <p className="last-check"><Clock3 size={14} aria-hidden="true" />最近检查：{lastCheckTime ? new Date(lastCheckTime).toLocaleTimeString('zh-CN', { hour12: false }) : '尚未检查'}</p>
          </div>
        </section>

        <section className="summary-strip" aria-label="股息率摘要">
          <div className="summary-item">
            <span>{viewMode === 'live' ? '最高估算股息率' : `最高股息率 · ${metricLabel}`}</span>
            <strong className={topRecord ? `yield-${getYieldTone(topRecord, metric, viewMode === 'live' ? displayValue(topRecord) : undefined)}` : undefined}>{formatYield(topRecord ? displayValue(topRecord) : null)}</strong>
            <p>{topRecord?.shortName ?? '暂无数据'} <span>{topRecord?.code ?? ''}</span></p>
          </div>
          <div className="summary-item">
            <span>21 只指数中位数</span>
            <strong>{formatYield(medianYield)}</strong>
            <p>同口径横向比较 <span>非加权平均</span></p>
          </div>
          <div className="summary-item">
            <span>有效数据覆盖</span>
            <strong>{validYields.length}<small> / {records.length}</small></strong>
            <p>完整指数清单 <span>缺失值不补齐</span></p>
          </div>
        </section>

        <DailySignalPanel alerts={dailySignalEvents} onOpen={openSignalAlert} />
        <SignalZonePanel records={records} metric={metric} thresholdOverrides={thresholdOverrides} onOpen={setSelectedCode} />

        {viewMode === 'official' && (status === 'offline' || status === 'partial') && (
          <div className="alert-banner" role="alert">
            <WifiOff size={20} aria-hidden="true" />
            <p>{status === 'offline' ? '官方数据源暂时无法访问，页面保留最近成功获取的数据。' : `${failedCodes.length} 只指数本次未能更新，其余数据已同步；未更新项保留上次结果。`}</p>
            <button type="button" onClick={() => void refresh()}>重试更新</button>
          </div>
        )}
        {viewMode === 'live' && liveWarning && (
          <div className="alert-banner" role="alert">
            <WifiOff size={20} aria-hidden="true" />
            <p>{liveWarning}</p>
            <button type="button" onClick={() => void refreshLive()}>重试更新</button>
          </div>
        )}

        <section className="ranking-section" id="ranking" aria-labelledby="ranking-title">
          <div className="section-heading">
            <div>
              <p className="section-index">YIELD RANKING</p>
              <h2 id="ranking-title">股息率榜单</h2>
            </div>
            <div className="view-controls">
              <span className="live-formula-note">TTM／总市值 · 与 Excel 回测同源</span>
            </div>
          </div>

          <div className="controls-panel">
            <div className="search-field">
              <label htmlFor="index-search">搜索指数</label>
              <div className="input-wrap">
                <Search size={18} aria-hidden="true" />
                <input id="index-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入名称或代码" autoComplete="off" />
              </div>
            </div>
            <div className="filter-field">
              <span className="control-label" id="filter-label">快速筛选</span>
              <div className="filter-buttons" role="group" aria-labelledby="filter-label">
                {FILTERS.map((item) => (
                  <button key={item} type="button" className={filter === item ? 'active' : ''} onClick={() => setFilter(item)} aria-pressed={filter === item}>{item}</button>
                ))}
              </div>
            </div>
            <div className="sort-field">
              <label htmlFor="sort-order">排序方式</label>
              <div className="select-wrap">
                <ArrowUpDown size={16} aria-hidden="true" />
                <select id="sort-order" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                  <option value="yield-desc">股息率从高到低</option>
                  <option value="yield-asc">股息率从低到高</option>
                  {viewMode === 'official' && <>
                    <option value="change-desc">日变动从大到小</option>
                    <option value="change-asc">日变动从小到大</option>
                  </>}
                </select>
              </div>
            </div>
            <div className="export-field">
              <span className="control-label">当前结果</span>
              <button type="button" className="secondary-button" onClick={exportCsv} disabled={!visibleRecords.length}>
                <Download size={17} aria-hidden="true" />导出 CSV
              </button>
            </div>
          </div>

          <div className="results-meta" aria-live="polite">
            <span>显示 <strong>{visibleRecords.length}</strong> 只指数</span>
            <span className="threshold-legend"><b className="yield-high">红色</b> 高于各指数最优买入阈值<span>·</span><b className="yield-low">绿色</b> 低于各指数最优卖出阈值</span>
          </div>

          {visibleRecords.length > 0 && viewMode === 'live' && <LiveIndexTable
            records={visibleRecords}
            estimates={estimates}
            metric={metric}
            rankByCode={rankByCode}
            updatedAt={liveUpdatedAt}
            onSelect={setSelectedCode}
            renderFavoriteButton={renderFavoriteButton}
          />}
          {visibleRecords.length > 0 && viewMode === 'official' && <>
              <div className="desktop-table-wrap">
                <table className="yield-table">
                  <thead>
                    <tr>
                      <th scope="col">排名</th>
                      <th scope="col">指数名称</th>
                      <th scope="col" className="numeric">最新股息率</th>
                      <th scope="col" className="numeric">日变动</th>
                      <th scope="col" className="numeric">20 日变动</th>
                      <th scope="col">20 日走势</th>
                      <th scope="col">估值日期</th>
                      <th scope="col"><span className="sr-only">操作</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRecords.map((record) => {
                      const value = metricValue(record, metric)
                      const rank = rankByCode.get(record.code) ?? 0
                      return (
                        <tr key={record.code} className={rank === 1 ? 'top-row' : ''}>
                          <td><span className={`rank-number ${rank <= 3 ? 'rank-top' : ''}`}>{String(rank).padStart(2, '0')}</span></td>
                          <td>
                            <button type="button" className="index-name-button" onClick={() => setSelectedCode(record.code)} aria-label={`查看${record.name}详情`}>
                              <span>{record.shortName}</span><small>{record.code} · {record.market}</small>
                            </button>
                          </td>
                          <td className="numeric yield-cell">
                            <strong className={`yield-${getYieldTone(record, metric)}`}>{formatYield(value)}</strong>
                            <span className="yield-bar" aria-hidden="true"><span style={{ transform: `scaleX(${value ? Math.max(0.025, value / maxYield) : 0})` }} /></span>
                          </td>
                          <td className="numeric"><ChangeValue value={metricChange(record, metric)} /></td>
                          <td className="numeric"><ChangeValue value={metricChange(record, metric, 19)} /></td>
                          <td><Sparkline values={metricHistory(record, metric)} label={`${record.shortName}近20日股息率走势`} /></td>
                          <td><span className="date-cell">{formatDate(record.latestDate)}</span></td>
                          <td>
                            <div className="row-actions">
                              {renderFavoriteButton(record)}
                              <button type="button" className="icon-button" onClick={() => setSelectedCode(record.code)} aria-label={`打开${record.name}趋势图`} title="查看趋势"><ArrowUpRight size={18} aria-hidden="true" /></button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mobile-list">
                {visibleRecords.map((record) => {
                  const rank = rankByCode.get(record.code) ?? 0
                  return (
                    <article className="mobile-index-card" key={record.code}>
                      <div className="mobile-card-top">
                        <span className={`rank-number ${rank <= 3 ? 'rank-top' : ''}`}>{String(rank).padStart(2, '0')}</span>
                        <button type="button" className="index-name-button" onClick={() => setSelectedCode(record.code)}>
                          <span>{record.shortName}</span><small>{record.code} · {record.market}</small>
                        </button>
                        {renderFavoriteButton(record)}
                      </div>
                      <div className="mobile-yield-row">
                        <strong className={`yield-${getYieldTone(record, metric)}`}>{formatYield(metricValue(record, metric))}</strong>
                        <Sparkline values={metricHistory(record, metric)} label={`${record.shortName}近20日股息率走势`} />
                      </div>
                      <div className="mobile-card-bottom">
                        <span>日变动 <ChangeValue value={metricChange(record, metric)} /></span>
                        <span>20 日 <ChangeValue value={metricChange(record, metric, 19)} /></span>
                        <button type="button" className="detail-link" onClick={() => setSelectedCode(record.code)}>趋势详情<ArrowUpRight size={15} aria-hidden="true" /></button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>}
            {!visibleRecords.length && (
              <div className="empty-state">
                <SearchX size={32} aria-hidden="true" />
                <h3>没有符合条件的指数</h3>
                <p>{filter === '已关注' && !favorites.size ? '还没有关注任何指数，点击榜单中的星标即可加入。' : '试试缩短关键词，或清除当前筛选条件。'}</p>
                <button type="button" className="secondary-button" onClick={resetFilters}>清除筛选</button>
              </div>
            )}
        </section>

        <section className="methodology-section" id="methodology" aria-labelledby="methodology-title">
          <div className="methodology-intro">
            <p className="section-index">METHODOLOGY</p>
            <h2 id="methodology-title">口径比数字更重要</h2>
            <p>榜单、历史走势、K 线信号与 Excel 回测使用同一份股息率序列，不再混用中证 D/P1、D/P2 或成份股反推估值。</p>
          </div>
          <div className="methodology-list">
            <details open>
              <summary>网页使用什么股息率口径？<span>01</span></summary>
              <p>20 个指数使用易方达指数公开文件中的 TTM 股息率：过去 12 个月成份股现金股息除以指数所在市场总市值；收盘点位也使用同一来源文件，与 Excel 回测完全一致。</p>
            </details>
            <details>
              <summary>H11140 为什么使用代理指标？<span>02</span></summary>
              <p>H11140 缺少同源逐日 TTM 文件，网页与 Excel 都使用 H11140 价格指数和 H01140 全收益指数计算 240 交易日股息再投资收益率代理，公式和数值保持一致。</p>
            </details>
            <details>
              <summary>数据如何更新与核对？<span>03</span></summary>
              <p>页面定期检查同源文件，按日期配对股息率和指数行情。缺失值显示为“—”，不会用其它口径补齐；网络异常时保留与 Excel 一致的本地快照。</p>
            </details>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <p>TTM 股息率与收盘点位来自易方达指数公开文件，K 线开高低参考中证行情；H11140 使用中证指数价格与全收益数据计算代理。仅供研究参考，不构成投资建议。</p>
        <a href="https://www.csindex.com.cn/zh-CN/indices/index" target="_blank" rel="noreferrer" className="text-link">访问中证指数官网 <ExternalLink size={15} aria-hidden="true" /></a>
      </footer>

      {viewMode === 'official' ? (
        <IndexDetailDialog
          key={selectedCode ?? 'official-none'}
          record={selectedRecord}
          metric={metric}
          klinePoints={selectedCode ? alignedKlineHistory[selectedCode] ?? [] : []}
          thresholdOverride={selectedCode ? thresholdOverrides[selectedCode] : undefined}
          signalAlerts={visibleSignalAlerts}
          onOpenSignal={openSignalAlert}
          onDismissSignals={dismissSignalAlerts}
          onThresholdsChange={changeThresholds}
          onClose={() => setSelectedCode(null)}
        />
      ) : (
        <LiveDetailDialog
          key={selectedCode ?? 'none'}
          record={selectedRecord}
          estimate={selectedLiveEstimate}
          metric={metric}
          updatedAt={liveUpdatedAt}
          history={selectedCode ? history[selectedCode] ?? [] : []}
          dailyPoints={selectedCode ? dailyHistory[selectedCode] ?? [] : []}
          dailyStatus={dailyStatus}
          dailyProgress={dailyProgress}
          klinePoints={selectedCode ? alignedKlineHistory[selectedCode] ?? [] : []}
          thresholdOverride={selectedCode ? thresholdOverrides[selectedCode] : undefined}
          signalAlerts={visibleSignalAlerts}
          onOpenSignal={openSignalAlert}
          onDismissSignals={dismissSignalAlerts}
          onThresholdsChange={changeThresholds}
          onClose={() => setSelectedCode(null)}
        />
      )}
      {!selectedRecord && <SignalAlertCenter alerts={visibleSignalAlerts} onOpen={openSignalAlert} onDismiss={dismissSignalAlerts} />}
      {exportMessage && <div className="toast" role="status"><Check size={17} aria-hidden="true" />{exportMessage}</div>}
    </div>
  )
}

export default App
