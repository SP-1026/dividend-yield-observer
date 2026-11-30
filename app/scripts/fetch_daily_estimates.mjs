import { readFileSync, writeFileSync } from 'node:fs'
import dns from 'node:dns'

dns.setDefaultResultOrder('ipv4first')

const snapshot = JSON.parse(readFileSync('src/data/weights-snapshot.json', 'utf8'))
const unique = new Map()
for (const record of snapshot.records) {
  for (const item of record.constituents) unique.set(`${item.market}.${item.quoteCode}`, item)
}
const securities = [...unique.values()]
const currentBySecurity = new Map()
for (let start = 0; start < securities.length; start += 50) {
  const chunk = securities.slice(start, start + 50)
  const secids = chunk.map((item) => `${item.market}.${item.quoteCode}`).join(',')
  const utQuery = process.env.EASTMONEY_UT ? `ut=${encodeURIComponent(process.env.EASTMONEY_UT)}&` : ''
  const url = `https://push2delay.eastmoney.com/api/qt/ulist.np/get?fltt=2&invt=2&${utQuery}fields=f12,f13,f14,f2,f133&secids=${secids}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`实时行情 HTTP ${response.status}`)
  const json = await response.json()
  for (const quote of json?.data?.diff ?? []) {
    if (typeof quote.f2 === 'number' && typeof quote.f133 === 'number' && quote.f2 > 0) {
      currentBySecurity.set(`${quote.f13}.${quote.f12}`, { price: quote.f2, dividendYield: quote.f133 })
    }
  }
}

const histories = new Map()
let cursor = 0
let failed = 0
const end = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '')
async function fetchWithRetry(item) {
  const key = `${item.market}.${item.quoteCode}`
  const current = currentBySecurity.get(key)
  if (!current) return
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const params = new URLSearchParams({
        secid: key,
        klt: '101',
        fqt: '0',
        end,
        lmt: '300',
        fields1: 'f1,f2,f3,f4,f5,f6',
        fields2: 'f51,f52,f53',
        ...(process.env.EASTMONEY_UT ? { ut: process.env.EASTMONEY_UT } : {}),
      })
      const response = await fetch(`https://push2his.eastmoney.com/api/qt/stock/kline/get?${params}`, { signal: AbortSignal.timeout(20000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const json = await response.json()
      const prices = (json?.data?.klines ?? []).map((line) => {
        const [date, , closeText] = line.split(',')
        const close = Number(closeText)
        return { date, close, dividendYield: current.dividendYield * current.price / close }
      }).filter((point) => point.close > 0 && point.date)
      if (!prices.length) throw new Error('empty kline')
      histories.set(key, prices)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)))
    }
  }
  failed += 1
}
const securitiesWithCurrent = securities.filter((item) => currentBySecurity.has(`${item.market}.${item.quoteCode}`))
async function worker() {
  while (cursor < securitiesWithCurrent.length) {
    const item = securitiesWithCurrent[cursor]
    cursor += 1
    await fetchWithRetry(item)
    if (cursor % 25 === 0) console.log(`进度 ${cursor}/${securitiesWithCurrent.length}，失败 ${failed}`)
  }
}
await Promise.all(Array.from({ length: 4 }, worker))
if (!histories.size) throw new Error('没有取得任何历史行情，未覆盖已有文件')

const dates = [...new Set([...histories.values()].flatMap((points) => points.map((point) => point.date)))].sort().slice(-250)
const history = {}
for (const record of snapshot.records) {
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
    return { date, value: usedWeight > 0 ? weighted / usedWeight : null, coverage: totalWeight > 0 ? usedWeight / totalWeight : 0 }
  })
  console.log(`${record.code}: ${history[record.code].length} 点，首日 ${history[record.code][0]?.value?.toFixed(4) ?? '—'}，末日 ${history[record.code].at(-1)?.value?.toFixed(4) ?? '—'}`)
}

async function fetchIndexKline(code, points) {
  const endDate = new Date()
  const startDate = new Date(endDate.getTime() - 365 * 24 * 60 * 60 * 1000)
  const compact = (date) => date.toISOString().slice(0, 10).replaceAll('-', '')
  const params = new URLSearchParams({ indexCode: code, startDate: compact(startDate), endDate: compact(endDate) })
  const response = await fetch(`https://www.csindex.com.cn/csindex-home/perf/index-perf?${params}`, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`指数 K 线 HTTP ${response.status}`)
  const json = await response.json()
  return (json?.data ?? []).map((row) => {
    const rawDate = String(row.tradeDate)
    const date = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
    const estimate = points.find((point) => point.date === date)
    return {
      date,
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      value: estimate?.value ?? null,
      coverage: estimate?.coverage ?? 0,
    }
  }).filter((point) => [point.open, point.high, point.low, point.close].every((value) => Number.isFinite(value) && value > 0))
}
const kline = {}
for (const code of Object.keys(history)) {
  try {
    kline[code] = await fetchIndexKline(code, history[code])
    console.log(`${code} K线=${kline[code].length} 根`)
  } catch (error) {
    console.log(`${code} K线获取失败：${error.message}`)
    kline[code] = []
  }
}
const output = {
  generatedAt: new Date().toISOString(),
  methodology: '最新官方持仓与分红数据，按不复权历史收盘价折算近250个交易日的估算股息率；K线为中证官方指数行情',
  totalSecurities: securitiesWithCurrent.length,
  failedSecurities: failed,
  history,
  kline,
}
writeFileSync('src/data/daily-estimates-snapshot.json', JSON.stringify(output, null, 2), 'utf8')
console.log(`Saved 21 indices -> src/data/daily-estimates-snapshot.json; failed=${failed}`)
