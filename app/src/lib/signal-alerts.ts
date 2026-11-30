import { getYieldSignal } from './valuation'
import type { IndexValuation, YieldSignal, YieldThresholds } from './valuation'
import type { IndexKlineHistory } from './live'

export interface SignalAlert {
  key: string
  code: string
  indexName: string
  signal: 'B' | 'S'
  date: string
  value: number
}

export function shanghaiDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function findNewSignalAlerts(
  records: IndexValuation[],
  klineHistory: IndexKlineHistory,
  thresholdOverrides: Record<string, YieldThresholds>,
  seenKeys: Set<string>,
  today = shanghaiDateKey(),
): SignalAlert[] {
  const alerts: SignalAlert[] = []
  for (const record of records) {
    let previousSignal: YieldSignal = null
    let initialized = false
    for (const point of klineHistory[record.code] ?? []) {
      const signal = getYieldSignal(record, point.value, thresholdOverrides[record.code])
      if (!initialized || signal !== previousSignal) {
        if (point.date === today && signal && point.value !== null) {
          const key = `${record.code}:${point.date}:${signal}`
          if (!seenKeys.has(key)) {
            alerts.push({
              key,
              code: record.code,
              indexName: record.shortName,
              signal,
              date: point.date,
              value: point.value,
            })
          }
        }
        previousSignal = signal
        initialized = true
      }
    }
  }
  return alerts
}

export function findDailySignalEvents(
  records: IndexValuation[],
  klineHistory: IndexKlineHistory,
  thresholdOverrides: Record<string, YieldThresholds>,
  today = shanghaiDateKey(),
): SignalAlert[] {
  return findNewSignalAlerts(records, klineHistory, thresholdOverrides, new Set(), today)
}
