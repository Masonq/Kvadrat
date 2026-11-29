import { useRef, useState } from 'react'
import { motion } from 'motion/react'

/**
 * Two-thumb slider over a fixed list of «round» values (ticks), so a drag always lands exactly
 * on 500, never 499/501. Left end = no minimum, right end = no maximum.
 */
export function RangeSlider({ ticks, min, max, onChange, format }: {
  ticks: number[]; min?: number | null; max?: number | null
  onChange: (min: number | null, max: number | null) => void
  format: (v: number, edge: 'min' | 'max' | null) => string
}) {
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<null | 'a' | 'b'>(null)
  const last = ticks.length - 1
  const idxOf = (v: number | null | undefined, dflt: number) => {
    if (v == null) return dflt
    let best = 0
    for (let i = 0; i < ticks.length; i++) if (Math.abs(ticks[i] - v) < Math.abs(ticks[best] - v)) best = i
    return best
  }
  const a = idxOf(min, 0), b = idxOf(max, last)
  const pct = (i: number) => (i / last) * 100

  const at = (x: number) => {
    const r = track.current!.getBoundingClientRect()
    return Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * last)
  }
  const tick = () => { try { (window as any).Telegram?.WebApp?.HapticFeedback?.selectionChanged?.() } catch { /* */ } }
  const emit = (na: number, nb: number) => {
    if (na === a && nb === b) return
    tick()
    onChange(na <= 0 ? null : ticks[na], nb >= last ? null : ticks[nb])
  }
  const down = (e: React.PointerEvent) => {
    const i = at(e.clientX)
    const which = Math.abs(i - a) < Math.abs(i - b) || (i === a && i === b && i <= a) ? 'a' : 'b'
    setDrag(which)
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    if (which === 'a') emit(Math.min(i, b), b); else emit(a, Math.max(i, a))
  }
  const move = (e: React.PointerEvent) => {
    if (!drag) return
    const i = at(e.clientX)
    if (drag === 'a') emit(Math.min(i, b), b); else emit(a, Math.max(i, a))
  }
  const up = () => setDrag(null)
  const spring = { type: 'spring' as const, stiffness: 700, damping: 45, mass: 0.6 }

  return (
    <div className="rs" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="rs-track" ref={track}>
        <motion.div className="rs-fill" initial={false} animate={{ left: `${pct(a)}%`, right: `${100 - pct(b)}%` }} transition={drag ? { duration: 0.08 } : spring} />
        {(['a', 'b'] as const).map((k) => {
          const i = k === 'a' ? a : b
          return (
            <motion.div key={k} className={`rs-thumb ${drag === k ? 'on' : ''}`} initial={false} animate={{ left: `${pct(i)}%`, scale: drag === k ? 1.18 : 1 }} transition={drag ? { left: { duration: 0.08 }, scale: spring } : spring}>
              {drag === k && (
                <motion.span className="rs-bubble tnum" initial={{ opacity: 0, y: 6, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
                  {format(ticks[i], i === 0 && k === 'a' ? 'min' : i === last && k === 'b' ? 'max' : null)}
                </motion.span>
              )}
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

const range = (from: number, to: number, step: number) => { const r: number[] = []; for (let v = from; v <= to; v += step) r.push(v); return r }
const uniq = (a: number[]) => [...new Set(a)]

/** Round, human values per deal; finer where people actually look. */
export const PRICE_TICKS: Record<string, number[]> = {
  rent: uniq([...range(0, 3000, 50), ...range(3000, 5000, 250)]),
  daily: uniq([...range(0, 100, 5), ...range(100, 300, 10), ...range(300, 600, 25)]),
  sale: uniq([...range(0, 100_000, 5_000), ...range(100_000, 300_000, 10_000), ...range(300_000, 600_000, 25_000), ...range(600_000, 1_000_000, 50_000)]),
}
export const AREA_TICKS = uniq([...range(0, 100, 5), ...range(100, 200, 10), ...range(200, 300, 25)])
