import weightJson from '../data/weights-snapshot.json'
import dailySnapshotJson from '../data/daily-estimates-snapshot.json'
import { INDEX_DEFINITIONS } from '../data/indices'
import type { IndexDefinition } from '../data/indices'

export interface ConstituentWeight {
  code: string
  quoteCode: string
  market: number
  name: string
  weight: number
}

export interface WeightRecord {
  code: string
  weightDate: string
  constituents: ConstituentWeight[]
  sourceUrl: string
}

export interface WeightSnapshot {
  generatedAt: string
  source: string
  records: WeightRecord[]
}

export interface LiveConstituent extends ConstituentWeight {
  price: number | null
  dividendYield: number | null
}

export interface LiveEstimate {
  code: string
  weightDate: string
  value: number | null
  coverage: number
  usedWeight: number
  totalWeight: number
  quoteCount: number
  constituentCount: number
  constituents: LiveConstituent[]
}

export interface WeightRefreshResult {
  records: WeightRecord[]
  failedCodes: string[]
  successCount: number
  generatedAt: string
}

export interface LiveRefreshResult {
  estimates: Record<string, LiveEstimate>
  updatedAt: string
  failedChunks: number
  totalChunks: number
}

export const BUNDLED_WEIGHT_SNAPSHOT = weightJson as WeightSnapshot
const WEIGHT_ROOT = import.meta.env.DEV
  ? '/csi-weights'
  : 'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/closeweight'
const QUOTE_ROOTS = [
  'https://push2delay.eastmoney.com/api/qt/ulist.np/get',
  'https://push2.eastmoney.com/api/qt/ulist.np/get',
]
const EASTMONEY_UT = import.meta.env.VITE_EASTMONEY_UT ?? ''

function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && value.trim() !== '-') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function security(rawCode: unknown, exchange: unknown): { quoteCode: string; market: number } {
  const code = String(rawCode)
  if (code.endsWith('.HK')) {
    return { quoteCode: code.slice(0, -3).padStart(5, '0'), market: 116 }
  }
  return { quoteCode: code.padStart(6, '0'), market: String(exchange).includes('上海') ? 1 : 0 }
}

async function fetchWeightRecord(definition: IndexDefinition, signal: AbortSignal): Promise<WeightRecord> {
  const sourceUrl = `${WEIGHT_ROOT}/${definition.code}closeweight.xls`
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const response = await fetch(`${sourceUrl}?_=${Date.now()}`, { cache: 'no-store', signal: requestSignal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await response.arrayBuffer(), { type: 'array' })
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!firstSheet) throw new Error('权重文件缺少工作表')
  const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, raw: true }).slice(1)
  const constituents = rows.map((row): ConstituentWeight | null => {
    const weight = numberValue(row[9])
    if (!row[4] || weight === null) return null
    return {
      code: String(row[4]),
      ...security(row[4], row[7]),
      name: String(row[5]),
      weight,
    }
  }).filter((item): item is ConstituentWeight => item !== null)
  if (!constituents.length) throw new Error('权重文件没有有效成分')
  const weightDate = rows.map((row) => String(row[0])).sort().at(-1)
  if (!weightDate) throw new Error('权重文件缺少日期')
  return { code: definition.code, weightDate, constituents, sourceUrl }
}

export async function refreshWeightRecords(current: WeightRecord[], signal: AbortSignal): Promise<WeightRefreshResult> {
  const results = await Promise.allSettled(INDEX_DEFINITIONS.map((definition) => fetchWeightRecord(definition, signal)))
  const currentByCode = new Map(current.map((record) => [record.code, record]))
  const failedCodes: string[] = []
  let successCount = 0
  results.forEach((result, index) => {
    const code = INDEX_DEFINITIONS[index].code
    if (result.status === 'fulfilled') {
      currentByCode.set(code, result.value)
      successCount += 1
    } else {
      failedCodes.push(code)
      if (signal.aborted) throw result.reason
    }
  })
  return {
    records: INDEX_DEFINITIONS.map((definition) => currentByCode.get(definition.code))
      .filter((record): record is WeightRecord => Boolean(record)),
    failedCodes,
    successCount,
    generatedAt: new Date().toISOString(),
  }
}

interface Quote {
  f12: string
  f13: number
  f14: string
  f2: unknown
  f18: unknown
  f133: unknown
}

async function fetchQuoteChunk(items: ConstituentWeight[], signal: AbortSignal): Promise<Quote[]> {
  const params = new URLSearchParams({
    fltt: '2',
    invt: '2',
    ...(EASTMONEY_UT ? { ut: EASTMONEY_UT } : {}),
    fields: 'f12,f13,f14,f2,f18,f20,f133',
    secids: items.map((item) => `${item.market}.${item.quoteCode}`).join(','),
  })
  let lastError: unknown = null
  for (const [index, root] of QUOTE_ROOTS.entries()) {
    try {
      const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
      const response = await fetch(`${root}?${params}`, { cache: 'no-store', signal: requestSignal })
      if (!response.ok) throw new Error(`行情接口 HTTP ${response.status}`)
      const payload = await response.json()
      return payload?.data?.diff ?? []
    } catch (error) {
      lastError = error
      if (index < QUOTE_ROOTS.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
    }
  }
  throw lastError
}

export async function refreshLiveEstimates(weights: WeightRecord[], signal: AbortSignal): Promise<LiveRefreshResult> {
  const uniqueSecurities = new Map<string, ConstituentWeight>()
  for (const record of weights) {
    for (const item of record.constituents) {
      uniqueSecurities.set(`${item.market}.${item.quoteCode}`, item)
    }
  }
  const securities = [...uniqueSecurities.values()]
  const quotes = new Map<string, Quote>()
  const totalChunks = Math.ceil(securities.length / 50)
  let failedChunks = 0
  for (let start = 0; start < securities.length; start += 50) {
    try {
      const chunk = await fetchQuoteChunk(securities.slice(start, start + 50), signal)
      for (const quote of chunk) quotes.set(`${quote.f13}.${quote.f12}`, quote)
    } catch (error) {
      if (signal.aborted) throw error
      failedChunks += 1
    }
  }
  if (totalChunks > 0 && failedChunks === totalChunks) {
    throw new Error('实时行情全部分组暂时不可用')
  }

  const estimates: Record<string, LiveEstimate> = {}
  for (const record of weights) {
    const totalWeight = record.constituents.reduce((sum, item) => sum + item.weight, 0)
    let usedWeight = 0
    let weighted = 0
    let quoteCount = 0
    const constituents = record.constituents.map((item): LiveConstituent => {
      const quote = quotes.get(`${item.market}.${item.quoteCode}`)
      const dividendYield = numberValue(quote?.f133)
      const price = numberValue(quote?.f2)
      if (dividendYield !== null) {
        usedWeight += item.weight
        weighted += item.weight * dividendYield
        quoteCount += 1
      }
      return { ...item, price, dividendYield }
    })
    estimates[record.code] = {
      code: record.code,
      weightDate: record.weightDate,
      value: usedWeight > 0 ? weighted / usedWeight : null,
      coverage: totalWeight > 0 ? usedWeight / totalWeight : 0,
      usedWeight,
      totalWeight,
      quoteCount,
      constituentCount: record.constituents.length,
      constituents,
    }
  }
  return { estimates, updatedAt: new Date().toISOString(), failedChunks, totalChunks }
}

export function formatWeightDate(date: string): string {
  const match = date.match(/^(\d{4})(\d{2})(\d{2})$/)
  return match ? `${Number(match[2])}月${Number(match[3])}日` : date
}


export interface DailyEstimatePoint {
  date: string
  value: number | null
  coverage: number
}

export type DailyEstimateHistory = Record<string, DailyEstimatePoint[]>
export type IndexKlineHistory = Record<string, IndexKlinePoint[]>

export interface IndexKlinePoint extends DailyEstimatePoint {
  open: number
  high: number
  low: number
  close: number
}

export const BUNDLED_DAILY_SNAPSHOT = dailySnapshotJson as {
  generatedAt: string
  history: DailyEstimateHistory
  kline?: IndexKlineHistory
}

export interface DailyRefreshResult {
  history: DailyEstimateHistory
  kline: IndexKlineHistory
  updatedAt: string
  totalSecurities: number
  failedSecurities: number
}

interface HistoricalPricePoint {
  date: string
  close: number
  dividendYield: number
}

async function fetchHistoricalPrices(
  item: ConstituentWeight,
  currentPrice: number,
  currentYield: number,
  signal: AbortSignal,
): Promise<HistoricalPricePoint[]> {
  const end = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()).replaceAll('-', '')
  const params = new URLSearchParams({
    secid: `${item.market}.${item.quoteCode}`,
    klt: '101',
    fqt: '0',
    end,
    lmt: '300',
    fields1: 'f1,f2,f3,f4,f5,f6',
    fields2: 'f51,f52,f53',
    ...(EASTMONEY_UT ? { ut: EASTMONEY_UT } : {}),
  })
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const response = await fetch(`https://push2his.eastmoney.com/api/qt/stock/kline/get?${params}`, {
    cache: 'no-store',
    signal: requestSignal,
  })
  if (!response.ok) throw new Error(`历史行情 HTTP ${response.status}`)
  const payload = await response.json()
  const lines: string[] = payload?.data?.klines ?? []
  return lines.map((line) => {
    const [date, , closeText] = line.split(',')
    const close = Number(closeText)
    return { date, close, dividendYield: currentYield * currentPrice / close }
  }).filter((point) => point.close > 0 && point.date)
}

export async function refreshDailyEstimates(
  weights: WeightRecord[],
  currentEstimates: Record<string, LiveEstimate>,
  signal: AbortSignal,
  onProgress?: (completed: number, total: number) => void,
  days = 250,
): Promise<DailyRefreshResult> {
  const currentBySecurity = new Map<string, { price: number; dividendYield: number }>()
  for (const estimate of Object.values(currentEstimates)) {
    for (const item of estimate.constituents) {
      if (item.price !== null && item.dividendYield !== null && item.price > 0) {
        currentBySecurity.set(`${item.market}.${item.quoteCode}`, {
          price: item.price,
          dividendYield: item.dividendYield,
        })
      }
    }
  }
  const securities = [...currentBySecurity.keys()].map((key) => {
    const [market, quoteCode] = key.split('.')
    return { code: quoteCode, quoteCode, market: Number(market), name: quoteCode, weight: 0 }
  })
  const histories = new Map<string, HistoricalPricePoint[]>()
  let cursor = 0
  let completed = 0
  let failedSecurities = 0

  async function worker() {
    while (cursor < securities.length) {
      const item = securities[cursor]
      cursor += 1
      const current = currentBySecurity.get(`${item.market}.${item.quoteCode}`)
      try {
        if (!current) continue
        const prices = await fetchHistoricalPrices(item, current.price, current.dividendYield, signal)
        histories.set(`${item.market}.${item.quoteCode}`, prices)
      } catch (error) {
        if (signal.aborted) throw error
        failedSecurities += 1
      } finally {
        completed += 1
        if (completed % 10 === 0 || completed === securities.length) onProgress?.(completed, securities.length)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, securities.length) }, worker))

  const dates = [...new Set(
    [...histories.values()].flatMap((points) => points.map((point) => point.date)),
  )].sort().slice(-days)
  const history: DailyEstimateHistory = {}
  for (const record of weights) {
    const totalWeight = record.constituents.reduce((sum, item) => sum + item.weight, 0)
    history[record.code] = dates.map((date) => {
      let usedWeight = 0
      let weighted = 0
      for (const item of record.constituents) {
        const point = histories.get(`${item.market}.${item.quoteCode}`)?.find((entry) => entry.date === date)
        if (point) {
          usedWeight += item.weight
          weighted += item.weight * point.dividendYield
        }
      }
      return {
        date,
        value: usedWeight > 0 ? weighted / usedWeight : null,
        coverage: totalWeight > 0 ? usedWeight / totalWeight : 0,
      }
    })
  }
  const kline = await refreshIndexKlines(history, signal)
  return {
    history,
    kline,
    updatedAt: new Date().toISOString(),
    totalSecurities: securities.length,
    failedSecurities,
  }
}


const INDEX_PERF_ROOT = import.meta.env.DEV
  ? '/csi-index-perf'
  : 'https://www.csindex.com.cn/csindex-home/perf/index-perf'

function compactDate(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll('-', '')
}

async function refreshIndexKlines(history: DailyEstimateHistory, signal: AbortSignal): Promise<IndexKlineHistory> {
  const endDate = new Date()
  const startDate = new Date(endDate.getTime() - 365 * 24 * 60 * 60 * 1000)
  const entries = Object.entries(history)
  const results = await Promise.allSettled(entries.map(async ([code, points]) => {
    const params = new URLSearchParams({
      indexCode: code,
      startDate: compactDate(startDate),
      endDate: compactDate(endDate),
    })
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
    const response = await fetch(`${INDEX_PERF_ROOT}?${params}`, { cache: 'no-store', signal: requestSignal })
    if (!response.ok) throw new Error(`指数 K 线 HTTP ${response.status}`)
    const payload = await response.json()
    const rows = Array.isArray(payload?.data) ? payload.data : []
    return rows.map((row: Record<string, unknown>): IndexKlinePoint | null => {
      const rawDate = String(row.tradeDate ?? '')
      const date = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
      const estimate = points.find((point) => point.date === date)
      const open = Number(row.open)
      const high = Number(row.high)
      const low = Number(row.low)
      const close = Number(row.close)
      if (!/^\d{8}$/.test(rawDate) || ![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)) return null
      return {
        date,
        open,
        high,
        low,
        close,
        value: estimate?.value ?? null,
        coverage: estimate?.coverage ?? 0,
      }
    }).filter((point: IndexKlinePoint | null): point is IndexKlinePoint => point !== null)
  }))
  const kline: IndexKlineHistory = {}
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') kline[entries[index][0]] = result.value
    else if (signal.aborted) throw result.reason
  })
  return kline
}
