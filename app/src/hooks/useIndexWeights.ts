import { useEffect, useRef, useState } from 'react'
import { INDEX_BY_CODE } from '../data/indices'
import { buildFallbackIndexWeights, fetchIndexWeights } from '../lib/index-weights'
import type { IndexWeights } from '../lib/index-weights'

export type IndexWeightsStatus = 'loading' | 'ready' | 'error'

const cache = new Map<string, IndexWeights>()

export function useIndexWeights(code: string | null) {
  const [data, setData] = useState<IndexWeights | null>(code ? cache.get(code) ?? buildFallbackIndexWeights(code) : null)
  const [status, setStatus] = useState<IndexWeightsStatus>(code && cache.has(code) ? 'ready' : 'loading')
  const [error, setError] = useState('')
  const requestRef = useRef(0)

  useEffect(() => {
    const requestId = ++requestRef.current
    if (!code) {
      Promise.resolve().then(() => {
        if (requestRef.current !== requestId) return
        setData(null)
        setStatus('loading')
        setError('')
      })
      return
    }
    const definition = INDEX_BY_CODE.get(code)
    if (!definition) {
      Promise.resolve().then(() => {
        if (requestRef.current !== requestId) return
        setData(null)
        setStatus('error')
        setError('未找到该指数的持仓定义。')
      })
      return
    }
    const controller = new AbortController()
    const fallback = cache.get(code) ?? buildFallbackIndexWeights(code)
    const cached = cache.has(code)
    Promise.resolve().then(() => {
      if (requestRef.current !== requestId) return
      setData(fallback)
      setStatus(cached ? 'ready' : 'loading')
      setError('')
    })
    fetchIndexWeights(definition, controller.signal).then((result) => {
      if (requestRef.current !== requestId) return
      cache.set(code, result)
      setData(result)
      setStatus('ready')
    }).catch((reason: unknown) => {
      if (requestRef.current !== requestId || controller.signal.aborted) return
      setStatus('error')
      setError(reason instanceof Error ? reason.message : '中证持仓数据暂时无法更新')
    })
    return () => controller.abort()
  }, [code])

  return { data, status, error }
}
