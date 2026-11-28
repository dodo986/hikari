import { useLayoutEffect, useRef, useState } from 'react'
import { Picker } from './Picker'
import styles from './SectionIndex.module.css'

export interface IndexEntry {
  id: string
  index: string
  label: string
}

export interface SectionIndexProps {
  entries: readonly IndexEntry[]
  activeId: string
  onSelect: (id: string) => void
  ariaLabel?: string
}

export function SectionIndex({ entries, activeId, onSelect, ariaLabel }: SectionIndexProps) {
  const navRef = useRef<HTMLElement>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [geom, setGeom] = useState<{ top: number; height: number } | null>(null)
  const [snap, setSnap] = useState(true)

  useLayoutEffect(() => {
    const nav = navRef.current
    const active = btnRefs.current[activeId]
    if (!nav || !active) {
      setGeom(null)
      return
    }
    const measure = () => {
      if (active.offsetParent === null) {
        setGeom(null)
        return
      }
      const navRect = nav.getBoundingClientRect()
      const actRect = active.getBoundingClientRect()
      setGeom({
        top: actRect.top - navRect.top,
        height: actRect.height,
      })
    }
    measure()
    const frame = requestAnimationFrame(() => setSnap(false))
    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [activeId, entries])

  return (
    <>
      <nav ref={navRef} aria-label={ariaLabel} className={styles.rail} data-l-snap={snap ? 'true' : undefined}>
        {geom && geom.height > 0 ? (
          <span
            className={['l-cut', 'l-pill-56', styles.selSlab].join(' ')}
            style={{
              transform: `translateY(${geom.top}px)`,
              blockSize: `${geom.height}px`,
            }}
            aria-hidden="true"
          />
        ) : null}
        {entries.map((entry) => {
          const active = entry.id === activeId
          return (
            <span key={entry.id} className={['l-focus-ring', styles.ring].join(' ')}>
              <button
                ref={(el) => {
                  btnRefs.current[entry.id] = el
                }}
                type="button"
                aria-current={active ? 'true' : undefined}
                className={['l-cut', 'l-pill-56', styles.row].join(' ')}
                onClick={() => onSelect(entry.id)}
              >
                <span className={['l-type-mono l-numeric', styles.idx].join(' ')}>{entry.index}</span>
                <span className={['l-type-row', styles.label].join(' ')}>{entry.label}</span>
              </button>
            </span>
          )
        })}
      </nav>
      <div className={styles.pickerWrap}>
        <Picker
          wide
          ariaLabel={ariaLabel}
          value={activeId}
          options={entries.map((entry) => ({
            value: entry.id,
            label: `${entry.index} · ${entry.label}`,
          }))}
          onChange={onSelect}
        />
      </div>
    </>
  )
}
