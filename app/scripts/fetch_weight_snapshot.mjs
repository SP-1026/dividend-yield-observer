import * as XLSX from 'xlsx'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const source = await readFile(path.join(root, 'src/data/indices.ts'), 'utf8')
const codes = [...source.matchAll(/code: '([^']+)'/g)].map((match) => match[1])
const outputPath = path.join(root, 'src/data/weights-snapshot.json')
const official = JSON.parse(await readFile(path.join(root, 'src/data/seed-data.json'), 'utf8'))
const officialByCode = new Map(official.records.map((record) => [record.code, record]))

function numberValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && value.trim() !== '-') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function security(rawCode, exchange) {
  const code = String(rawCode)
  if (code.endsWith('.HK')) {
    return { quoteCode: code.slice(0, -3).padStart(5, '0'), market: 116 }
  }
  return { quoteCode: code.padStart(6, '0'), market: String(exchange).includes('上海') ? 1 : 0 }
}

async function fetchWeights(code) {
  const sourceUrl = `https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/closeweight/${code}closeweight.xls`
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`${code} 权重文件 HTTP ${response.status}`)
  const workbook = XLSX.read(await response.arrayBuffer(), { type: 'array' })
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, raw: true }).slice(1)
  const constituents = rows.map((row) => {
    const weight = numberValue(row[9])
    if (!row[4] || weight === null) return null
    return {
      code: String(row[4]),
      ...security(row[4], row[7]),
      name: String(row[5]),
      weight,
    }
  }).filter(Boolean)
  if (!constituents.length) throw new Error(`${code} 权重文件没有有效成分`)
  const weightDate = rows.map((row) => String(row[0])).sort().at(-1)
  return { code, weightDate, constituents, sourceUrl }
}

async function fetchQuotes(items) {
  const quotes = []
  for (let start = 0; start < items.length; start += 50) {
    const secids = items.slice(start, start + 50).map((item) => `${item.market}.${item.quoteCode}`).join(',')
    const utQuery = process.env.EASTMONEY_UT ? `ut=${encodeURIComponent(process.env.EASTMONEY_UT)}&` : ''
    const url = `https://push2delay.eastmoney.com/api/qt/ulist.np/get?fltt=2&invt=2&${utQuery}fields=f12,f13,f14,f2,f18,f20,f133&secids=${secids}`
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!response.ok) throw new Error(`行情接口 HTTP ${response.status}`)
    const json = await response.json()
    quotes.push(...(json?.data?.diff ?? []))
  }
  return quotes
}

const records = []
const coverage = []
for (const code of codes) {
  const record = await fetchWeights(code)
  records.push(record)
  const quotes = await fetchQuotes(record.constituents)
  const byCode = new Map(quotes.map((quote) => [`${quote.f13}.${quote.f12}`, quote]))
  const totalWeight = record.constituents.reduce((sum, item) => sum + item.weight, 0)
  let usedWeight = 0
  let weighted = 0
  const missing = []
  for (const item of record.constituents) {
    const quote = byCode.get(`${item.market}.${item.quoteCode}`)
    const dividendYield = numberValue(quote?.f133)
    if (dividendYield === null) {
      missing.push(item.name)
    } else {
      usedWeight += item.weight
      weighted += item.weight * dividendYield
    }
  }
  const estimate = usedWeight ? weighted / usedWeight : null
  const officialRecord = officialByCode.get(code)
  coverage.push({
    code,
    weightDate: record.weightDate,
    constituents: record.constituents.length,
    coverage: usedWeight / totalWeight,
    estimate,
    officialDp2: officialRecord?.dividendYield2,
    difference: estimate !== null && officialRecord ? estimate - officialRecord.dividendYield2 : null,
    missing,
  })
  console.log(`${code} ${record.weightDate} 成分=${record.constituents.length} 覆盖=${(usedWeight / totalWeight * 100).toFixed(2)}% 估算=${estimate?.toFixed(4) ?? '—'} 官方DP2=${officialRecord?.dividendYield2 ?? '—'} 缺失=${missing.slice(0, 3).join('、')}`)
  await new Promise((resolve) => setTimeout(resolve, 120))
}

const snapshot = {
  generatedAt: new Date().toISOString(),
  source: '中证指数有限公司官方成分权重文件',
  records,
}
await writeFile(outputPath, JSON.stringify(snapshot, null, 2), 'utf8')
await writeFile(path.join(root, 'weight-coverage-report.json'), JSON.stringify(coverage, null, 2), 'utf8')
console.log(`Saved ${records.length} weight records -> ${outputPath}`)
