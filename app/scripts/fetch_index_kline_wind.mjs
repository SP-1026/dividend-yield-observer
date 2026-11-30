import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const cli = process.env.WIND_CLI ?? 'wind-mcp-skill/scripts/cli.mjs'
const snapshotPath = path.join(process.cwd(), 'src/data/daily-estimates-snapshot.json')
const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'))
const cacheDir = path.join(process.cwd(), '.wind-cache')
mkdirSync(cacheDir, { recursive: true })
const endDate = new Date()
const startDate = new Date(endDate.getTime() - 365 * 24 * 60 * 60 * 1000)
const compact = (date) => date.toISOString().slice(0, 10).replaceAll('-', '')

function parseCsv(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/)
  const columns = header.split(',')
  return lines.map((line) => {
    const values = line.split(',')
    return Object.fromEntries(columns.map((column, index) => [column, values[index]]))
  })
}

for (const code of Object.keys(snapshot.history)) {
  const windCode = code === '000015' || code === '000151' ? `${code}.SH` : `${code}.CSI`
  const params = JSON.stringify({ windcode: windCode, begin_date: compact(startDate), end_date: compact(endDate), period: '1d' })
  try {
    const { stdout } = await execFileAsync(process.execPath, [cli, 'call', 'index_data', 'get_index_kline', params], { maxBuffer: 12 * 1024 * 1024 })
    const match = stdout.match(/Detailed and complete data saved to (.+?\.csv)/)
    if (!match) throw new Error('没有找到 Wind 完整 CSV 路径')
    const sourcePath = match[1].replace(/\\\\/g, '\\')
    const targetPath = path.join(cacheDir, path.basename(sourcePath))
    copyFileSync(sourcePath, targetPath)
    const rows = parseCsv(readFileSync(targetPath, 'utf8'))
    const estimates = snapshot.history[code]
    snapshot.kline[code] = rows.map((row) => {
      const estimate = estimates.find((point) => point.date === row.trade_date)
      return {
        date: row.trade_date,
        open: Number(row.open),
        high: Number(row.high),
        low: Number(row.low),
        close: Number(row.close),
        value: estimate?.value ?? null,
        coverage: estimate?.coverage ?? 0,
      }
    }).filter((point) => [point.open, point.high, point.low, point.close].every((value) => Number.isFinite(value) && value > 0))
    console.log(`${code} ${windCode}: ${snapshot.kline[code].length} 根`)
  } catch (error) {
    console.log(`${code} ${windCode} 获取失败：${error.message}`)
    snapshot.kline[code] = []
  }
}
snapshot.klineSource = 'Wind'
writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2), 'utf8')
console.log('Saved Wind K-line data -> src/data/daily-estimates-snapshot.json')
