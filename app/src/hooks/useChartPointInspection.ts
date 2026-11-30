import { useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'

interface ChartPointInspectionOptions {
  count: number
  width: number
  innerWidth: number
  marginLeft: number
}

export function useChartPointInspection({ count, width, innerWidth, marginLeft }: ChartPointInspectionOptions) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

  const indexFromPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !count) return null
    const svgX = ((event.clientX - bounds.left) / bounds.width) * width
    const ratio = (svgX - marginLeft) / innerWidth
    return Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))))
  }

  const inspectPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const index = indexFromPointer(event)
    if (index !== null) setActiveIndex(index)
  }

  const selectPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const index = indexFromPointer(event)
    if (index === null) return
    setSelectedIndex(index)
    setActiveIndex(null)
  }

  const inspectKey = (event: ReactKeyboardEvent<SVGSVGElement>) => {
    if (!count) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const direction = event.key === 'ArrowRight' ? 1 : -1
      const current = selectedIndex ?? activeIndex ?? (direction > 0 ? -1 : count)
      setSelectedIndex(Math.max(0, Math.min(count - 1, current + direction)))
      setActiveIndex(null)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setSelectedIndex(activeIndex ?? selectedIndex ?? count - 1)
      setActiveIndex(null)
    } else if (event.key === 'Escape') {
      setSelectedIndex(null)
      setActiveIndex(null)
    }
  }

  return {
    activeIndex,
    selectedIndex,
    clearSelection: () => setSelectedIndex(null),
    interactionProps: {
      onPointerMove: inspectPointer,
      onPointerDown: inspectPointer,
      onPointerLeave: () => setActiveIndex(null),
      onClick: selectPointer,
      onKeyDown: inspectKey,
    },
  }
}
