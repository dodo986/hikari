import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Glyph } from './Glyph'
import styles from './Tabs.module.css'

export interface TabItem<T extends string> {
  id: T
  label: string
  icon?: string
  count?: number
  disabled?: boolean
  tabId?: string
  panelId?: string
  content?: ReactNode
}

export interface TabsProps<T extends string> {
  value: T
  items: readonly TabItem<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  className?: string
  idPrefix?: string
}

export function Tabs<T extends string>({
  value,
  items,
  onChange,
  ariaLabel,
  className,
  idPrefix,
}: TabsProps<T>) {
  const generatedPrefix = useId()
  const prefix = idPrefix ?? generatedPrefix
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [geom, setGeom] = useState<{ left: number; width: number } | null>(null)
  const [snap, setSnap] = useState(true)

  useLayoutEffect(() => {
    const root = rootRef.current
    const active = btnRefs.current[value]
    if (!root || !active) {
      if (!active) setGeom(null)
      return
    }

    const measure = () => {
      const rootRect = root.getBoundingClientRect()
      const actRect = active.getBoundingClientRect()
      setGeom({
        left: actRect.left - rootRect.left + root.scrollLeft,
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
  }, [value, items])

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const enabled = items.filter((item) => !item.disabled)
    const idx = enabled.findIndex((item) => item.id === value)
    if (idx < 0 || enabled.length === 0) return

    let nextIdx = -1
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % enabled.length
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + enabled.length) % enabled.length
    else if (event.key === 'Home') nextIdx = 0
    else if (event.key === 'End') nextIdx = enabled.length - 1
    if (nextIdx < 0) return

    const target = enabled[nextIdx]
    if (!target) return
    event.preventDefault()
    onChange(target.id)
    btnRefs.current[target.id]?.focus()
  }

  const resolvedTabId = (item: TabItem<T>) => item.tabId ?? `${prefix}-tab-${item.id}`
  const resolvedPanelId = (item: TabItem<T>) => item.panelId ?? `${prefix}-panel-${item.id}`
  const activeItem = items.find((item) => item.id === value)
  const hasPanels = items.some((item) => item.content !== undefined)

  return (
    <>
      <div
        ref={rootRef}
        role="tablist"
        aria-label={ariaLabel}
        data-l-snap={snap ? 'true' : undefined}
        onKeyDown={onKeyDown}
        className={[styles.root, className ?? ''].filter(Boolean).join(' ')}
      >
        {items.map((item) => {
          const selected = item.id === value
          return (
            <span key={item.id} className={['l-focus-ring', styles.ring].join(' ')}>
              <button
                ref={(el) => {
                  btnRefs.current[item.id] = el
                }}
                id={resolvedTabId(item)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={resolvedPanelId(item)}
                tabIndex={selected ? 0 : -1}
                disabled={item.disabled}
                className={styles.tab}
                onClick={() => onChange(item.id)}
              >
                {item.icon ? <Glyph name={item.icon} size={18} /> : null}
                <span>{item.label}</span>
                {typeof item.count === 'number' ? (
                  <span className={['l-type-mono l-numeric', styles.count].join(' ')}>{item.count}</span>
                ) : null}
              </button>
            </span>
          )
        })}
        {geom && geom.width > 0 ? (
          <span
            className={styles.blade}
            style={{
              transform: `translateX(${geom.left}px)`,
              inlineSize: `${geom.width}px`,
            }}
            aria-hidden="true"
          />
        ) : null}
      </div>
      {hasPanels && activeItem && !activeItem.disabled ? (
        <div
          key={activeItem.id}
          role="tabpanel"
          tabIndex={0}
          id={resolvedPanelId(activeItem)}
          aria-labelledby={resolvedTabId(activeItem)}
          className={styles.panel}
        >
          {activeItem.content}
        </div>
      ) : null}
    </>
  )
}
