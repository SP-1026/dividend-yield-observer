import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CACHE_KEY,
  OFFICIAL_SNAPSHOT,
  getInitialRecords,
  isSnapshot,
  mergeSnapshot,
  refreshOfficialValuations,
} from '../lib/valuation'
import type { IndexValuation } from '../lib/valuation'

export type RefreshStatus = 'idle' | 'refreshing' | 'live' | 'partial' | 'offline'
const REFRESH_INTERVAL = 5 * 60 * 1000

function readCache(): { records: IndexValuation[]; generatedAt: string } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isSnapshot(parsed)) return null
    const records = mergeSnapshot(parsed)
    return records.length ? { records, generatedAt: parsed.generatedAt } : null
  } catch {
    return null
  }
}

export function useDividendData() {
  const [cached] = useState(readCache)
  const [records, setRecords] = useState<IndexValuation[]>(cached?.records ?? getInitialRecords())
  const [status, setStatus] = useState<RefreshStatus>('idle')
  const [failedCodes, setFailedCodes] = useState<string[]>([])
  const [lastAttempt, setLastAttempt] = useState<string | null>(null)
  const lastSuccessRef = useRef(cached?.generatedAt ?? OFFICIAL_SNAPSHOT.generatedAt)
  const recordsRef = useRef(records)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    recordsRef.current = records
  }, [records])

  const refresh = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setStatus('refreshing')
    setLastAttempt(new Date().toISOString())
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const result = await refreshOfficialValuations(recordsRef.current, controller.signal)
      if (!mounted.current) return
      setRecords(result.records)
      setFailedCodes(result.failedCodes)
      setStatus(result.successCount === 0 ? 'offline' : result.failedCodes.length ? 'partial' : 'live')
      if (result.successCount > 0) {
        lastSuccessRef.current = result.generatedAt
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            generatedAt: result.generatedAt,
            source: '易方达指数公开TTM股息率与收盘点位；H11140为中证全收益代理',
            records: result.records,
          }))
        } catch {
          // Storage may be unavailable in private browsing; live data still works.
        }
      }
    } catch (error) {
      if (!mounted.current || controller.signal.aborted) return
      setStatus('offline')
      setFailedCodes(recordsRef.current.map((record) => record.code))
      console.warn('TTM股息率更新失败，继续显示最近快照。', error)
    } finally {
      inFlight.current = false
      controllerRef.current = null
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void refresh()
    const interval = window.setInterval(() => void refresh(), REFRESH_INTERVAL)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - Date.parse(lastSuccessRef.current) >= REFRESH_INTERVAL) {
        void refresh()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      mounted.current = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
      controllerRef.current?.abort()
    }
  }, [refresh])

  return { records, status, failedCodes, lastAttempt, refresh }
}
