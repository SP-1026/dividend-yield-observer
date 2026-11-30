import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const cli = process.env.WIND_CLI ?? 'wind-mcp-skill/scripts/cli.mjs'
const dataDir = path.join(process.cwd(), 'backtest', 'data')
const cacheDir = path.join(dataDir, 'launch-cache')
mkdirSync(cacheDir, { recursive: true })
const indices = [
  ['000015', '上证红利指数'], ['000151', '上证国有企业红利指数'], ['000821', '沪深300红利指数'],
  ['000825', '中证中央企业红利指数'], ['000922', '中证红利指数'], ['930740', '沪深300红利低波动指数'],
  ['930955', '中证红利低波动100指数'], ['H11140', '中证香港红利指数'], ['H30269', '中证红利低波动指数'],
  ['931132', '中证诚通央企红利指数'], ['931233', '中证港股通央企红利指数'], ['931722', '中证国新港股通央企红利指数'],
  ['932315', '中证全指红利质量指数'], ['932422', '中证A500红利低波动指数'], ['H30270', '中证红利价值指数'],
  ['H50040', '上证红利低波动指数'], ['930914', '中证港股通高股息投资指数'], ['932039', '中证国新央企股东回报指数'],
  ['930839', '中证港股通高股息精选指数'], ['932305', '中证智选高股息策略指数'], ['H30366', '中证高股息策略指数'],
]
const records = []
const failures = []
for (const [code, name] of indices) {
  const windcode = code === '000015' || code === '000151' ? `${code}.SH` : `${code}.CSI`
  try {
    const params = JSON.stringify({ question: `查询${windcode}指数的发布日期` })
    const { stdout } = await execFileAsync(process.execPath, [cli, 'call', 'index_data', 'get_index_basicinfo', params], { maxBuffer: 4 * 1024 * 1024, timeout: 120000 })
    if (stdout.includes('"isError": true') || stdout.includes('"code": "NETWORK_ERROR"')) throw new Error(stdout.slice(-800))
    const match = stdout.match(/saved to (.+?\.csv)/)
    if (!match) throw new Error('没有找到发布日期 CSV')
    const sourcePath = match[1].replace(/\\\\/g, '\\')
    const targetPath = path.join(cacheDir, `${code}.csv`)
    copyFileSync(sourcePath, targetPath)
    const lines = readFileSync(targetPath, 'utf8').trim().split(/\r?\n/)
    const header = lines[0].split(',')
    const values = lines[1]?.split(',') ?? []
    const row = Object.fromEntries(header.map((column, index) => [column, values[index]]))
    if (!row['发布日期']) throw new Error('发布日期为空')
    records.push({ code, name, windcode, launchDate: row['发布日期'], source: 'Wind get_index_basicinfo' })
    console.log(`${code} ${name}: ${row['发布日期']}`)
  } catch (error) {
    failures.push({ code, name, error: error.message })
    console.log(`${code} ${name} 获取失败：${error.message}`)
  }
  await new Promise((resolve) => setTimeout(resolve, 1200))
}
writeFileSync(path.join(dataDir, 'launch_dates.json'), JSON.stringify({ records, failures }, null, 2), 'utf8')
console.log(`发布日期完成 ${records.length}/${indices.length}，失败 ${failures.length}`)
if (failures.length) process.exitCode = 1
