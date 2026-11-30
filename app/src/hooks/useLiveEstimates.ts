import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BUNDLED_DAILY_SNAPSHOT,
  BUNDLED_WEIGHT_SNAPSHOT,
  refreshDailyEstimates,
  refreshLiveEstimates,
  refreshWeightRecords,
} from '../lib/live'
import type { DailyEstimateHistory, IndexKlineHistory, LiveEstimate, WeightRecord } from '../lib/live'

export type LiveStatus = 'idle' | 'refreshing' | 'live' | 'error'
export interface EstimateHistoryPoint {
  timestamp: string
  value: number
  coverage?: number
}
export type EstimateHistory = Record<string, EstimateHistoryPoint[]>
const CACHE_KEY = 'dividend-index-live-estimates-v1'
const REFRESH_INTERVAL = 60 * 1000
const WEIGHT_TTL = 24 * 60 * 60 * 1000
const WEIGHT_RETRY = 60 * 60 * 1000
const MAX_HISTORY_POINTS = 500

interface LiveCache {
  weights: WeightRecord[]
  estimates: Record<string, LiveEstimate>
  updatedAt: string | null
  weightUpdatedAt: string
  history?: EstimateHistory
  dailyHistory?: DailyEstimateHistory
  dailyUpdatedAt?: string
  klineHistory?: IndexKlineHistory
}

function readCache(): LiveCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LiveCache>
    if (!Array.isArray(parsed.weights) || !parsed.estimates || typeof parsed.estimates !== 'object') return null
    return {
      weights: parsed.weights,
      estimates: parsed.estimates,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      weightUpdatedAt: typeof parsed.weightUpdatedAt === 'string' ? parsed.weightUpdatedAt : BUNDLED_WEIGHT_SNAPSHOT.generatedAt,
      history: parsed.history && typeof parsed.history === 'object' ? parsed.history : {},
      dailyHistory: parsed.dailyHistory && typeof parsed.dailyHistory === 'object' ? parsed.dailyHistory : {},
      dailyUpdatedAt: typeof parsed.dailyUpdatedAt === 'string' ? parsed.dailyUpdatedAt : undefined,
      klineHistory: parsed.klineHistory && typeof parsed.klineHistory === 'object' ? parsed.klineHistory : {},
    }
  } catch {
    return null
  }
}

function getInitialDaily(cached: LiveCache | null) {
  const hasUsableCache = cached?.dailyHistory
    && Object.values(cached.dailyHistory).some((points) => points.length > 0)
  const hasCachedKline = cached?.klineHistory && Object.keys(cached.klineHistory).length > 0
  const bundledKline = BUNDLED_DAILY_SNAPSHOT.kline ?? {}
  const cachedTimestamp = Date.parse(cached?.dailyUpdatedAt ?? '')
  const cacheIsValid = Number.isFinite(cachedTimestamp) && cachedTimestamp <= Date.now() + 5 * 60 * 1000
  const bundledIsNewer = !cacheIsValid || Date.parse(BUNDLED_DAILY_SNAPSHOT.generatedAt) > cachedTimestamp
  if (bundledIsNewer) {
    return { history: BUNDLED_DAILY_SNAPSHOT.history, updatedAt: BUNDLED_DAILY_SNAPSHOT.generatedAt, kline: bundledKline }
  }
  return hasUsableCache
    ? { history: cached.dailyHistory!, updatedAt: cached.dailyUpdatedAt, kline: hasCachedKline ? cached.klineHistory! : bundledKline }
    : { history: BUNDLED_DAILY_SNAPSHOT.history, updatedAt: BUNDLED_DAILY_SNAPSHOT.generatedAt, kline: bundledKline }
}

export function useLiveEstimates(enabled: boolean) {
  const [cached] = useState(readCache)
  const [initialDaily] = useState(() => getInitialDaily(cached))
  const [weights, setWeights] = useState<WeightRecord[]>(cached?.weights ?? BUNDLED_WEIGHT_SNAPSHOT.records)
  const [estimates, setEstimates] = useState<Record<string, LiveEstimate>>(cached?.estimates ?? {})
  const [history, setHistory] = useState<EstimateHistory>(cached?.history ?? {})
  const historyRef = useRef<EstimateHistory>(cached?.history ?? {})
  const [dailyHistory, setDailyHistory] = useState<DailyEstimateHistory>(initialDaily.history)
  const dailyHistoryRef = useRef<DailyEstimateHistory>(initialDaily.history)
  const [klineHistory, setKlineHistory] = useState<IndexKlineHistory>(initialDaily.kline)
  const klineHistoryRef = useRef<IndexKlineHistory>(initialDaily.kline)
  const [dailyUpdatedAt, setDailyUpdatedAt] = useState<string | undefined>(initialDaily.updatedAt)
  const dailyUpdatedAtRef = useRef<string | undefined>(initialDaily.updatedAt)
  const [dailyStatus, setDailyStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    Object.keys(initialDaily.history).length ? 'ready' : 'idle',
  )
  const [dailyProgress, setDailyProgress] = useState({ completed: 0, total: 0 })
  const dailyInFlight = useRef(false)
  const lastDailyAttemptRef = useRef(0)
  const [status, setStatus] = useState<LiveStatus>('idle')
  const [updatedAt, setUpdatedAt] = useState<string | null>(cached?.updatedAt ?? null)
  const [weightUpdatedAt, setWeightUpdatedAt] = useState(cached?.weightUpdatedAt ?? BUNDLED_WEIGHT_SNAPSHOT.generatedAt)
  const [warning, setWarning] = useState('')
  const weightsRef = useRef(weights)
  const estimatesRef = useRef(estimates)
  const weightUpdatedAtRef = useRef(weightUpdatedAt)
  const updatedAtRef = useRef(updatedAt)
  const lastWeightAttemptRef = useRef(0)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    weightsRef.current = weights
  }, [weights])

  useEffect(() => {
    estimatesRef.current = estimates
  }, [estimates])

  const ensureDailyHistory = useCallback(async () => {
    if (dailyInFlight.current || !enabled || !Object.keys(estimatesRef.current).length) return
    const now = Date.now()
    if (dailyUpdatedAtRef.current && now - Date.parse(dailyUpdatedAtRef.current) < WEIGHT_TTL) return
    if (now - lastDailyAttemptRef.current < WEIGHT_RETRY) return
    dailyInFlight.current = true
    lastDailyAttemptRef.current = now
    setDailyStatus('loading')
    setDailyProgress({ completed: 0, total: 0 })
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const result = await refreshDailyEstimates(
        weightsRef.current,
        estimatesRef.current,
        controller.signal,
        (completed, total) => setDailyProgress({ completed, total }),
      )
      dailyHistoryRef.current = result.history
      setDailyHistory(result.history)
      klineHistoryRef.current = result.kline
      setKlineHistory(result.kline)
      dailyUpdatedAtRef.current = result.updatedAt
      setDailyUpdatedAt(result.updatedAt)
      setDailyStatus('ready')
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          weights: weightsRef.current,
          estimates: estimatesRef.current,
          updatedAt: updatedAtRef.current,
          weightUpdatedAt: weightUpdatedAtRef.current,
          history: historyRef.current,
          dailyHistory: result.history,
          dailyUpdatedAt: result.updatedAt,
          klineHistory: result.kline,
        } satisfies LiveCache))
      } catch {
        // The computed history is still available for this session.
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setDailyStatus('error')
        console.warn('近 20 日估算历史生成失败。', error)
      }
    } finally {
      dailyInFlight.current = false
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [enabled])

  const refresh = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setStatus('refreshing')
    setWarning('')
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      let activeWeights = weightsRef.current
      const now = Date.now()
      const shouldRefreshWeights = now - Date.parse(weightUpdatedAtRef.current) >= WEIGHT_TTL
        && now - lastWeightAttemptRef.current >= WEIGHT_RETRY
      if (shouldRefreshWeights) {
        lastWeightAttemptRef.current = now
        const weightResult = await refreshWeightRecords(weightsRef.current, controller.signal)
        if (weightResult.successCount > 0) {
          activeWeights = weightResult.records
          weightsRef.current = activeWeights
          setWeights(activeWeights)
          weightUpdatedAtRef.current = weightResult.generatedAt
          setWeightUpdatedAt(weightResult.generatedAt)
        }
        if (weightResult.failedCodes.length > 0) {
          setWarning(`${weightResult.failedCodes.length} 只指数的权重文件暂未更新，已沿用最近持仓。`)
        }
      }

      const result = await refreshLiveEstimates(activeWeights, controller.signal)
      if (!mounted.current) return
      setEstimates(result.estimates)
      estimatesRef.current = result.estimates
      setUpdatedAt(result.updatedAt)
      updatedAtRef.current = result.updatedAt
      setStatus('live')
      if (result.failedChunks > 0) {
        setWarning(`${result.failedChunks} 组实时行情暂未更新，已按有效权重计算覆盖率，下一分钟自动重试。`)
      }
      const nextHistory = { ...historyRef.current }
      if (result.failedChunks === 0) {
        for (const estimate of Object.values(result.estimates)) {
          if (estimate.value === null) continue
          const series = nextHistory[estimate.code] ?? []
          if (series.at(-1)?.timestamp === result.updatedAt) continue
          nextHistory[estimate.code] = [
            ...series,
            { timestamp: result.updatedAt, value: estimate.value },
          ].slice(-MAX_HISTORY_POINTS)
        }
        historyRef.current = nextHistory
        setHistory(nextHistory)
      }
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          weights: activeWeights,
          estimates: result.estimates,
          updatedAt: result.updatedAt,
          weightUpdatedAt: weightUpdatedAtRef.current,
          history: nextHistory,
          dailyHistory: dailyHistoryRef.current,
          dailyUpdatedAt: dailyUpdatedAtRef.current,
          klineHistory: klineHistoryRef.current,
        } satisfies LiveCache))
      } catch {
        // Live estimates still work when browser storage is unavailable.
      }
      void ensureDailyHistory()
    } catch (error) {
      if (!mounted.current || controller.signal.aborted) return
      setStatus('error')
      setWarning('实时行情暂时无法访问，估算值保留上次结果。')
      console.warn('实时行情更新失败。', error)
    } finally {
      inFlight.current = false
      controllerRef.current = null
    }
  }, [ensureDailyHistory])

  useEffect(() => {
    if (!enabled) return
    mounted.current = true
    void refresh()
    const interval = window.setInterval(() => void refresh(), REFRESH_INTERVAL)
    const handleVisibility = () => {
      const lastUpdate = updatedAtRef.current ? Date.parse(updatedAtRef.current) : 0
      if (document.visibilityState === 'visible' && Date.now() - lastUpdate >= REFRESH_INTERVAL) {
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
  }, [enabled, refresh])

  return {
    weights,
    estimates,
    history,
    dailyHistory,
    klineHistory,
    dailyStatus,
    dailyProgress,
    dailyUpdatedAt,
    status,
    updatedAt,
    weightUpdatedAt,
    warning,
    refresh,
  }
}
