import industryJson from '../data/security-industries.json'
import { BUNDLED_WEIGHT_SNAPSHOT } from './live'
import type { ConstituentWeight, WeightRecord } from './live'
import type { IndexDefinition } from '../data/indices'

export interface SecurityIndustry {
  name: string
  industry: string
  industryEn: string
  subIndustry: string
  subIndustryEn: string
}

export interface WeightedConstituent extends ConstituentWeight, SecurityIndustry {}

export interface IndustryWeight {
  name: string
  nameEn: string
  weight: number
  pct: number
}

export interface IndexWeights {
  code: string
  weightDate: string
  sourceUrl: string
  industrySourceUrl: string
  constituents: WeightedConstituent[]
  topConstituents: WeightedConstituent[]
  industries: IndustryWeight[]
  totalWeight: number
  top10Weight: number
}

const INDUSTRY_BY_CODE = (industryJson as { records: Record<string, SecurityIndustry> }).records
const WEIGHT_ROOT = import.meta.env.DEV
  ? '/csi-weights'
  : 'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/closeweight'
const INDUSTRY_SEARCH_ROOT = import.meta.env.DEV
  ? '/csi-industry-search'
  : 'https://www.csindex.com.cn/csindex-home/indexInfo/security-industry-search'

function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && value.trim() !== '-') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function securityCode(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (raw.toUpperCase().endsWith('.HK')) {
    const digits = raw.slice(0, -3)
    return `${String(Number(digits)).padStart(4, '0')}.HK`
  }
  return raw.padStart(6, '0')
}

function dateValue(value: unknown): string {
  const raw = String(value ?? '').trim()
  const match = raw.match(/^(\d{4})-?(\d{2})-?(\d{2})$/)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : raw
}

export function buildIndexWeights(
  code: string,
  constituents: ConstituentWeight[],
  weightDate: string,
  sourceUrl: string,
  industryOverrides: Record<string, SecurityIndustry> = {},
): IndexWeights {
  const weighted = constituents.map((item): WeightedConstituent => {
    const industryCode = securityCode(item.code)
    const industry = industryOverrides[industryCode] ?? INDUSTRY_BY_CODE[industryCode] ?? {
      name: item.name,
      industry: '未分类',
      industryEn: 'Unclassified',
      subIndustry: '未分类',
      subIndustryEn: 'Unclassified',
    }
    return { ...item, ...industry }
  }).sort((a, b) => b.weight - a.weight)
  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0)
  const groups = new Map<string, { nameEn: string; weight: number }>()
  for (const item of weighted) {
    const group = groups.get(item.industry) ?? { nameEn: item.industryEn, weight: 0 }
    group.weight += item.weight
    groups.set(item.industry, group)
  }
  const industries = [...groups.entries()].map(([name, group]) => ({
    name,
    nameEn: group.nameEn,
    weight: group.weight,
    pct: totalWeight > 0 ? group.weight / totalWeight * 100 : 0,
  })).sort((a, b) => b.weight - a.weight)
  const topConstituents = weighted.slice(0, 10)
  return {
    code,
    weightDate: dateValue(weightDate),
    sourceUrl,
    industrySourceUrl: INDUSTRY_SEARCH_ROOT,
    constituents: weighted,
    topConstituents,
    industries,
    totalWeight,
    top10Weight: topConstituents.reduce((sum, item) => sum + item.weight, 0),
  }
}

export function buildFallbackIndexWeights(code: string): IndexWeights | null {
  const record = BUNDLED_WEIGHT_SNAPSHOT.records.find((item) => item.code === code)
  return record ? buildIndexWeights(code, record.constituents, record.weightDate, record.sourceUrl) : null
}

async function fetchWeightRecord(definition: IndexDefinition, signal: AbortSignal): Promise<WeightRecord> {
  const sourceUrl = `${WEIGHT_ROOT}/${definition.code}closeweight.xls`
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const response = await fetch(`${sourceUrl}?_=${Date.now()}`, { cache: 'no-store', signal: requestSignal })
  if (!response.ok) throw new Error(`中证持仓文件 HTTP ${response.status}`)
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await response.arrayBuffer(), { type: 'array' })
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!firstSheet) throw new Error('持仓文件缺少工作表')
  const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, raw: true }).slice(1)
  const constituents = rows.map((row): ConstituentWeight | null => {
    const weight = numberValue(row[9])
    if (!row[4] || weight === null) return null
    return {
      code: securityCode(row[4]),
      quoteCode: securityCode(row[4]),
      market: String(row[4]).toUpperCase().endsWith('.HK') ? 116 : String(row[7]).includes('上海') ? 1 : 0,
      name: String(row[5]),
      weight,
    }
  }).filter((item): item is ConstituentWeight => item !== null)
  if (!constituents.length) throw new Error('持仓文件没有有效成分')
  const weightDate = rows.map((row) => String(row[0])).sort().at(-1)
  if (!weightDate) throw new Error('持仓文件缺少日期')
  return { code: definition.code, weightDate, constituents, sourceUrl }
}

async function fetchSecurityIndustry(code: string, signal: AbortSignal): Promise<SecurityIndustry | null> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(15000)])
  const response = await fetch(INDUSTRY_SEARCH_ROOT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ searchInput: code, pageNum: 1, pageSize: 10, sortField: null, sortOrder: null }),
    signal: requestSignal,
  })
  if (!response.ok) return null
  const payload = await response.json() as { data?: Array<Record<string, string>> }
  const item = payload.data?.find((row) => row.securityCode === code)
  return item ? {
    name: item.securityName,
    industry: item.cics1stName,
    industryEn: item.cics1stNameEn,
    subIndustry: item.cics2ndName,
    subIndustryEn: item.cics2ndNameEn,
  } : null
}

export async function fetchIndexWeights(definition: IndexDefinition, signal: AbortSignal): Promise<IndexWeights> {
  const record = await fetchWeightRecord(definition, signal)
  const missing = [...new Set(record.constituents.map((item) => securityCode(item.code)))]
    .filter((code) => !INDUSTRY_BY_CODE[code])
  const overrides: Record<string, SecurityIndustry> = {}
  let cursor = 0
  async function worker() {
    while (cursor < missing.length) {
      const code = missing[cursor]
      cursor += 1
      const industry = await fetchSecurityIndustry(code, signal)
      if (industry) overrides[code] = industry
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, worker))
  return buildIndexWeights(definition.code, record.constituents, record.weightDate, record.sourceUrl, overrides)
}
