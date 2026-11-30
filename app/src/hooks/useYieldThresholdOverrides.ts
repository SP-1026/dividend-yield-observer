import { useEffect, useState } from 'react'
import type { YieldThresholds } from '../lib/valuation'

const STORAGE_KEY = 'dividend-index-yield-thresholds-v2'

type ThresholdOverrides = Record<string, YieldThresholds>

function loadOverrides(): ThresholdOverrides {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const entries = Object.entries(value).flatMap(([code, candidate]): Array<[string, YieldThresholds]> => {
      if (!candidate || typeof candidate !== 'object') return []
      const { buy, sell } = candidate as Record<string, unknown>
      return typeof buy === 'number' && Number.isFinite(buy) && buy > 0
        && typeof sell === 'number' && Number.isFinite(sell) && sell > 0 && buy > sell
        ? [[code, { buy, sell }]]
        : []
    })
    return Object.fromEntries(entries)
  } catch {
    return {}
  }
}

export function useYieldThresholdOverrides() {
  const [thresholdOverrides, setThresholdOverrides] = useState<ThresholdOverrides>(loadOverrides)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(thresholdOverrides))
    } catch {
      // Custom thresholds remain available for this session when storage is blocked.
    }
  }, [thresholdOverrides])

  const changeThresholds = (code: string, thresholds: YieldThresholds | undefined) => {
    setThresholdOverrides((current) => {
      const next = { ...current }
      if (thresholds) next[code] = thresholds
      else delete next[code]
      return next
    })
  }

  return { thresholdOverrides, changeThresholds }
}
