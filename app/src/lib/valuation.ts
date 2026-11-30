import seedJson from '../data/seed-data.json'
import { INDEX_BY_CODE, INDEX_DEFINITIONS } from '../data/indices'
import type { IndexDefinition } from '../data/indices'
import type { IndexKlinePoint } from './live'

export type YieldMetric = 'dividendYield1' | 'dividendYield2'

export interface YieldPoint {
  date: string
  dividendYield1: number | null
  dividendYield2: number | null
}

export interface SnapshotRecord {
  code: string
  name: string
  officialName: string
  latestDate: string
  dividendYield1: number | null
  dividendYield2: number | null
  history: YieldPoint[]
  sourceUrl: string
  sourceLastModified?: string | null
  kline?: IndexKlinePoint[]
  klineVersion?: number
}

export interface Snapshot {
  generatedAt: string
  source: string
  records: SnapshotRecord[]
  errors?: Array<{ code: string; name: string; error: string }>
}

export interface IndexValuation extends SnapshotRecord, IndexDefinition {}

export interface RefreshResult {
  records: IndexValuation[]
  failedCodes: string[]
  successCount: number
  generatedAt: string
}

const YIELD_ROOT = import.meta.env.DEV
  ? '/efunds-dividend'
  : 'https://cdn.efunds.com.cn/etf-net/index_dividend_ratio'
const PRICE_ROOT = import.meta.env.DEV
  ? '/efunds-price'
  : 'https://cdn.efunds.com.cn/etf-net/index_eod_price'
const PERF_ROOT = import.meta.env.DEV
  ? '/csi-index-perf'
  : 'https://www.csindex.com.cn/csindex-home/perf/index-perf'
const CHECKPOINT_URL = import.meta.env.DEV
  ? '/csi-checkpoint'
  : 'https://www.csindex.com.cn/csindex-home/data-service/indexValuation'
export const OFFICIAL_SNAPSHOT = seedJson as Snapshot
export const CACHE_KEY = 'dividend-index-official-snapshot-v2'

function numericValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function dateValue(value: unknown): string | null {
  const raw = String(value ?? '').trim()
  const match = raw.match(/^(\d{4})-?(\d{2})-?(\d{2})$/)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null
}

export function enrichRecord(record: SnapshotRecord): IndexValuation | null {
  const definition = INDEX_BY_CODE.get(record.code)
  return definition ? { ...definition, ...record } : null
}

export function getInitialRecords(): IndexValuation[] {
  return OFFICIAL_SNAPSHOT.records
    .map(enrichRecord)
    .filter((record): record is IndexValuation => record !== null)
}

export function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Snapshot>
  return typeof candidate.generatedAt === 'string' && Array.isArray(candidate.records)
}

export function mergeSnapshot(snapshot: Snapshot): IndexValuation[] {
  return snapshot.records
    .map(enrichRecord)
    .filter((record): record is IndexValuation => record !== null)
}

interface PricePoint {
  date: string
  open: number
  high: number
  low: number
  close: number
}

interface YieldSeriesPoint {
  date: string
  value: number
}

interface PerformanceResult {
  points: PricePoint[]
  sourceUrl: string
  sourceLastModified: string | null
}

function compactDate(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll('-', '')
}

async function fetchIndexPerformance(code: string, signal: AbortSignal, allowCloseOnly = false): Promise<PerformanceResult> {
  const endDate = new Date()
  const startDate = new Date(endDate.getTime() - 2000 * 24 * 60 * 60 * 1000)
  const params = new URLSearchParams({
    indexCode: code,
    startDate: compactDate(startDate),
    endDate: compactDate(endDate),
  })
  const sourceUrl = `${PERF_ROOT}?${params}`
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const response = await fetch(`${sourceUrl}&_=${Date.now()}`, { cache: 'no-store', signal: requestSignal })
  if (!response.ok) throw new Error(`指数行情 HTTP ${response.status}`)
  const payload: unknown = await response.json()
  const rows = (payload as { data?: Array<Record<string, unknown>> }).data ?? []
  const points = rows.map((row): PricePoint | null => {
    const date = dateValue(row.tradeDate)
    const open = numericValue(row.open)
    const high = numericValue(row.high)
    const low = numericValue(row.low)
    const close = numericValue(row.close)
    if (!date || close === null || (!allowCloseOnly && (open === null || high === null || low === null))) return null
    return { date, open: open ?? close, high: high ?? close, low: low ?? close, close }
  }).filter((point): point is PricePoint => point !== null && point.open > 0 && point.high > 0 && point.low > 0 && point.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  return { points, sourceUrl, sourceLastModified: response.headers.get('Last-Modified') }
}

async function fetchEfundsYieldHistory(definition: IndexDefinition, signal: AbortSignal) {
  const sourceUrl = `${YIELD_ROOT}_${definition.code.toLowerCase()}.json`
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const response = await fetch(`${sourceUrl}?_=${Date.now()}`, { cache: 'no-store', signal: requestSignal })
  if (!response.ok) throw new Error(`股息率文件 HTTP ${response.status}`)
  const rows = await response.json() as Array<{ trdDt?: unknown; dividendYield?: unknown }>
  const points = rows.map((row): YieldSeriesPoint | null => {
    const date = dateValue(row.trdDt)
    const value = numericValue(row.dividendYield)
    return date && value !== null && value > 0 ? { date, value } : null
  }).filter((point): point is YieldSeriesPoint => point !== null)
    .sort((a, b) => a.date.localeCompare(b.date))
  return { points, sourceUrl, sourceLastModified: response.headers.get('Last-Modified') }
}

async function fetchEfundsPriceHistory(definition: IndexDefinition, signal: AbortSignal) {
  const sourceUrl = `${PRICE_ROOT}_${definition.code.toLowerCase()}.json`
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const response = await fetch(`${sourceUrl}?_=${Date.now()}`, { cache: 'no-store', signal: requestSignal })
  if (!response.ok) throw new Error(`收盘点位文件 HTTP ${response.status}`)
  const rows = await response.json() as Array<{ trdDt?: unknown; pxClose?: unknown }>
  const points = new Map<string, number>()
  for (const row of rows) {
    const date = dateValue(row.trdDt)
    const close = numericValue(row.pxClose)
    if (date && close !== null && close > 0) points.set(date, close)
  }
  return points
}

function buildKline(prices: PricePoint[], yields: YieldSeriesPoint[]): IndexKlinePoint[] {
  const yieldByDate = new Map(yields.map((point) => [point.date, point.value]))
  return prices.flatMap((point): IndexKlinePoint[] => {
    const value = yieldByDate.get(point.date)
    return value === undefined ? [] : [{ ...point, value, coverage: 1 }]
  }).slice(-750)
}

function makeAlignedRecord(
  definition: IndexDefinition,
  prices: PricePoint[],
  yields: YieldSeriesPoint[],
  sourceUrl: string,
  sourceLastModified: string | null,
): SnapshotRecord {
  const kline = buildKline(prices, yields)
  if (!kline.length) throw new Error('没有配对的股息率与行情数据')
  const allHistory = kline.map((point) => ({
    date: point.date,
    dividendYield1: point.value,
    dividendYield2: point.value,
  }))
  const history = allHistory.slice(-20)
  const latest = allHistory[allHistory.length - 1]
  return {
    code: definition.code,
    name: definition.name,
    officialName: definition.shortName,
    latestDate: latest.date,
    dividendYield1: latest.dividendYield1,
    dividendYield2: latest.dividendYield2,
    history,
    sourceUrl,
    sourceLastModified,
    kline,
    klineVersion: 3,
  }
}

async function fetchHongKongDividend(definition: IndexDefinition, signal: AbortSignal): Promise<SnapshotRecord> {
  const [priceResult, totalResult] = await Promise.all([
    fetchIndexPerformance('H11140', signal),
    fetchIndexPerformance('H01140', signal, true),
  ])
  const totalByDate = new Map(totalResult.points.map((point) => [point.date, point.close]))
  const joined = priceResult.points.flatMap((point) => {
    const totalClose = totalByDate.get(point.date)
    return totalClose === undefined ? [] : [{ ...point, totalClose }]
  })
  const yields = joined.slice(240).map((point, index): YieldSeriesPoint => {
    const previous = joined[index]
    return {
      date: point.date,
      value: ((point.totalClose / previous.totalClose) / (point.close / previous.close) - 1) * 100,
    }
  }).filter((point) => Number.isFinite(point.value) && point.value > 0)
  return makeAlignedRecord(definition, joined, yields, totalResult.sourceUrl, totalResult.sourceLastModified)
}

export async function fetchOfficialValuation(
  definition: IndexDefinition,
  signal: AbortSignal,
  previous?: SnapshotRecord,
): Promise<SnapshotRecord> {
  if (definition.code === 'H11140') return fetchHongKongDividend(definition, signal)
  const [yieldResult, efundsPrices] = await Promise.all([
    fetchEfundsYieldHistory(definition, signal),
    fetchEfundsPriceHistory(definition, signal),
  ])
  let officialPoints: PricePoint[] = []
  try {
    officialPoints = (await fetchIndexPerformance(definition.code, signal)).points
  } catch (error) {
    if (signal.aborted) throw error
  }
  const officialByDate = new Map(officialPoints.map((point) => [point.date, point]))
  const previousByDate = new Map((previous?.kline ?? []).map((point) => [point.date, point]))
  const prices = [...efundsPrices.entries()].map(([date, close]): PricePoint => {
    const official = officialByDate.get(date)
    const old = previousByDate.get(date)
    const open = official?.open ?? old?.open ?? close
    return {
      date,
      open,
      close,
      high: Math.max(open, close, official?.high ?? old?.high ?? close),
      low: Math.min(open, close, official?.low ?? old?.low ?? close),
    }
  }).sort((a, b) => a.date.localeCompare(b.date))
  return makeAlignedRecord(
    definition,
    prices,
    yieldResult.points,
    yieldResult.sourceUrl,
    yieldResult.sourceLastModified,
  )
}

async function fetchOfficialCheckpointDate(signal: AbortSignal): Promise<string | null> {
  try {
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)])
    const response = await fetch(`${CHECKPOINT_URL}?_=${Date.now()}`, {
      cache: 'no-store',
      signal: requestSignal,
    })
    if (!response.ok) return null
    const payload: unknown = await response.json()
    const tradeDate = (payload as { data?: { tradeDate?: unknown } }).data?.tradeDate
    return dateValue(tradeDate)
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }
}

export async function refreshOfficialValuations(
  current: IndexValuation[],
  signal: AbortSignal,
): Promise<RefreshResult> {
  const checkpointDate = await fetchOfficialCheckpointDate(signal)
  const hasCompleteSnapshot = current.length === INDEX_DEFINITIONS.length
    && INDEX_DEFINITIONS.every((definition) => current.some((record) => record.code === definition.code))
  if (checkpointDate && hasCompleteSnapshot && current.every((record) => record.latestDate >= checkpointDate)
    && current.every((record) => (record.kline?.at(-1)?.date ?? '') >= checkpointDate)
    && current.every((record) => record.klineVersion === 3)) {
    return {
      records: current,
      failedCodes: [],
      successCount: current.length,
      generatedAt: new Date().toISOString(),
    }
  }

  const results = new Array<PromiseSettledResult<SnapshotRecord>>(INDEX_DEFINITIONS.length)
  let nextIndex = 0
  async function worker() {
    while (nextIndex < INDEX_DEFINITIONS.length) {
      const index = nextIndex
      nextIndex += 1
      try {
        const value = await fetchOfficialValuation(
          INDEX_DEFINITIONS[index],
          signal,
          current.find((record) => record.code === INDEX_DEFINITIONS[index].code),
        )
        results[index] = { status: 'fulfilled', value }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, INDEX_DEFINITIONS.length) }, worker))
  const currentByCode = new Map(current.map((record) => [record.code, record]))
  const failedCodes: string[] = []
  let successCount = 0
  results.forEach((result, index) => {
    const definition = INDEX_DEFINITIONS[index]
    if (result.status === 'fulfilled') {
      currentByCode.set(definition.code, { ...definition, ...result.value })
      successCount += 1
    } else {
      failedCodes.push(definition.code)
      if (signal.aborted) throw result.reason
    }
  })
  return {
    records: INDEX_DEFINITIONS.map((definition) => currentByCode.get(definition.code))
      .filter((record): record is IndexValuation => Boolean(record)),
    failedCodes,
    successCount,
    generatedAt: new Date().toISOString(),
  }
}

export function metricValue(record: IndexValuation, metric: YieldMetric): number | null {
  return record[metric]
}

export type YieldTone = 'high' | 'low' | 'neutral'
export type YieldSignal = 'B' | 'S' | null
export interface YieldThresholds {
  buy: number
  sell: number
}

const OPTIMAL_YIELD_THRESHOLDS: Record<string, YieldThresholds> = {
  '000015': { buy: 5.5, sell: 3.25 },
  '000151': { buy: 5, sell: 4.5 },
  '000821': { buy: 4.75, sell: 4.25 },
  '000825': { buy: 5, sell: 3.25 },
  '000922': { buy: 4.75, sell: 4 },
  '930740': { buy: 4.5, sell: 3.75 },
  '930955': { buy: 4.5, sell: 3 },
  H11140: { buy: 6.25, sell: 5.5 },
  H30269: { buy: 4.5, sell: 4 },
  '931132': { buy: 4.5, sell: 3.75 },
  '931233': { buy: 6, sell: 5.5 },
  '931722': { buy: 7, sell: 5.25 },
  '932315': { buy: 4, sell: 3.25 },
  '932422': { buy: 4.25, sell: 3.75 },
  H30270: { buy: 4.5, sell: 4 },
  H50040: { buy: 4.25, sell: 3.75 },
  '930914': { buy: 6.25, sell: 5.75 },
  '932039': { buy: 4.5, sell: 4 },
  '930839': { buy: 4.75, sell: 4.25 },
  '932305': { buy: 6, sell: 5.25 },
  H30366: { buy: 3.75, sell: 3.25 },
}

export function getYieldThresholds(record: IndexValuation): YieldThresholds {
  return OPTIMAL_YIELD_THRESHOLDS[record.code] ?? (record.market === '港股' || record.code === '932305'
    ? { buy: 6.25, sell: 5.625 }
    : { buy: 5, sell: 4.5 })
}

export function getYieldSignal(record: IndexValuation, value: number | null, thresholdOverride?: YieldThresholds): YieldSignal {
  if (value === null) return null
  const thresholds = thresholdOverride ?? getYieldThresholds(record)
  if (value > thresholds.buy) return 'B'
  if (value < thresholds.sell) return 'S'
  return null
}

export function getYieldTone(record: IndexValuation, metric: YieldMetric, overrideValue?: number | null): YieldTone {
  const value = overrideValue === undefined ? metricValue(record, metric) : overrideValue
  const signal = getYieldSignal(record, value)
  if (signal === 'B') return 'high'
  if (signal === 'S') return 'low'
  return 'neutral'
}

export function metricChange(record: IndexValuation, metric: YieldMetric, offset = 1): number | null {
  const points = record.history.filter((point) => point[metric] !== null)
  if (points.length <= offset) return null
  const latest = points[points.length - 1][metric]
  const earlier = points[points.length - 1 - offset][metric]
  return latest !== null && earlier !== null ? latest - earlier : null
}

export function metricHistory(record: IndexValuation, metric: YieldMetric): number[] {
  return record.history
    .map((point) => point[metric])
    .filter((value): value is number => value !== null)
}

export function formatYield(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(2)}%`
}

export function formatPp(value: number | null): string {
  if (value === null) return '—'
  return `${value > 0 ? '+' : ''}${value.toFixed(2)} pct`
}

export function formatDate(date: string): string {
  const [, month, day] = date.split('-')
  return `${Number(month)}月${Number(day)}日`
}
