import { useEffect, useRef, useState, type ReactNode } from 'react'
import { mediumDate, shortDate } from '../domain/dates'
import type { ISODate } from '../domain/types'
import { axisUsd, usdRound } from '../lib/format'

interface Label {
  /** Left edge in pixels. */
  left: number
  align: 'text-left' | 'text-center' | 'text-right'
}

/**
 * Places the labels that fit without touching, most important first. Points are drawn to scale,
 * so those close to each other can't all be named; their marks are always drawn.
 */
export function placeLabels(positions: number[], priority: number[], width: number, size: number): Map<number, Label> {
  const placed = new Map<number, Label>()
  for (const index of priority) {
    const x = (positions[index]! / 100) * width
    const left = Math.min(Math.max(0, x - size / 2), width - size)
    if ([...placed.values()].some((other) => Math.abs(other.left - left) < size)) continue
    placed.set(index, { left, align: x < size / 2 ? 'text-left' : x > width - size / 2 ? 'text-right' : 'text-center' })
  }
  return placed
}

export interface RailPoint {
  amount: number
  /** 0–100 along the line. */
  at: number
  /** Second line, and its short form for phones. */
  name: string
  shortName: string
  date: ISODate | null
  reached: boolean
}

/** A line drawn to scale, with a mark per point and names and dates where they fit. */
export function Rail({
  label,
  valueText,
  progress,
  position,
  points,
  next,
  theoretical = false,
  tooClose,
}: {
  label: string
  valueText: string
  /** 0–100, read aloud. */
  progress: number
  position: number
  points: RailPoint[]
  /** Index of the point ahead: the first to be named, after the last one. */
  next: number
  theoretical?: boolean
  /** Shown when some points are left without a name. */
  tooClose?: ReactNode
}) {
  const list = useRef<HTMLOListElement>(null)
  const [width, setWidth] = useState(1000)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [])
  const hasDates = points.some((point) => point.date)
  // Room for one name: "$25,000" or "$25K", and its date.
  const isWide = window.matchMedia('(min-width: 48rem)').matches
  const size = isWide ? (hasDates ? 88 : 62) : points.some((point) => point.shortName.length > 6 || point.amount >= 1e6) ? 48 : 40
  const labels = placeLabels(
    points.map((point) => point.at),
    [...new Set([points.length - 1, next, ...points.keys()])],
    width,
    size,
  )
  return (
    <div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        aria-valuetext={valueText}
        className="relative h-7"
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line" />
        <div
          className={`absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full transition-[width] duration-700 ${theoretical ? 'bg-compound' : 'bg-up-mark'}`}
          style={{ width: `${position}%` }}
        />
        {points.map(({ amount, at, reached }) => (
          <span
            key={amount}
            className={`absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 ${reached ? 'bg-ink' : 'bg-faint'}`}
            style={{ left: `clamp(1px, ${at}%, calc(100% - 1px))` }}
          />
        ))}
        <span
          className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-page bg-ink ring-2 transition-[left] duration-700 ${theoretical ? 'ring-compound' : 'ring-up-mark'}`}
          style={{ left: `clamp(8px, ${position}%, calc(100% - 8px))` }}
        />
      </div>
      <ol ref={list} className={`relative text-[13px] md:text-sm ${hasDates ? 'h-[84px] md:h-16' : 'h-11'}`}>
        {points.map(({ amount, name, shortName, date, reached }, index) => {
          const place = labels.get(index)
          return (
            <li
              key={amount}
              className={`${place ? `absolute top-0 whitespace-nowrap ${place.align}` : 'sr-only'} ${reached ? 'text-ink' : 'text-muted'}`}
              style={place && { left: place.left, width: size }}
            >
              <span className="block text-xs font-medium tabular-nums md:text-sm">
                <span className="md:hidden">{amount < 10_000 ? `$${amount / 1000}K` : axisUsd(amount)}</span>
                <span className="hidden md:inline">{usdRound(amount)}</span>
              </span>
              <span className="block text-xs text-faint md:text-[13px]">
                <span className="md:hidden">{shortName}</span>
                <span className="hidden md:inline">{name}</span>
              </span>
              {date && (
                // The year gets its own line on phones, where the points sit close together.
                <span className="mt-0.5 block text-xs md:text-[13px]">
                  <span className="hidden md:inline">{mediumDate(date)}</span>
                  <span className="md:hidden">
                    {shortDate(date)}
                    <span className="block">{date.slice(0, 4)}</span>
                  </span>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {tooClose && labels.size < points.length && <p className="mt-3 text-sm text-faint">{tooClose}</p>}
    </div>
  )
}
