import { useLayoutEffect, useRef, useState } from 'react'
import { Glyph } from './Glyph'
import styles from './Segmented.module.css'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: string
  count?: number
  disabled?: boolean
}

export interface SegmentedProps<T extends string> {
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  className?: string
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: SegmentedProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [geom, setGeom] = useState<{ left: number; width: number } | null>(null)
  const [snap, setSnap] = useState(true)

  useLayoutEffect(() => {
    const root = rootRef.current
    const active = btnRefs.current[value]
    if (!root) return
    if (!active) {
      setGeom(null)
      return
    }

    const measure = () => {
      const rootRect = root.getBoundingClientRect()
      const actRect = active.getBoundingClientRect()
      setGeom({
        left: actRect.left - rootRect.left,
        width: actRect.width,
      })
    }

    measure()
    const frame = requestAnimationFrame(() => setSnap(false))

    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [value, options])

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={ariaLabel}
      data-l-snap={snap ? 'true' : undefined}
      className={['l-cut', 'l-pill-56', styles.root, className ?? ''].filter(Boolean).join(' ')}
    >
      {geom && geom.width > 0 ? (
        <span
          className={['l-cut', 'l-pill-56', styles.slab].join(' ')}
          style={{
            transform: `translateX(${geom.left}px)`,
            inlineSize: `${geom.width}px`,
            left: 0,
            insetInlineStart: 'auto',
          }}
          aria-hidden="true"
        />
      ) : null}
      {options.map((opt) => {
        const selected = opt.value === value
        return (
          <span key={opt.value} className={['l-focus-ring', styles.ring].join(' ')}>
            <button
              ref={(el) => {
                btnRefs.current[opt.value] = el
              }}
              type="button"
              disabled={opt.disabled}
              aria-pressed={selected}
              className={styles.option}
              onClick={() => onChange(opt.value)}
            >
              {opt.icon ? <Glyph name={opt.icon} size={17} /> : null}
              <span>{opt.label}</span>
              {typeof opt.count === 'number' ? (
                <span className={['l-type-mono l-numeric', styles.count].join(' ')}>{opt.count}</span>
              ) : null}
            </button>
          </span>
        )
      })}
    </div>
  )
}
