import { useEffect, useRef } from 'react'
import { useT } from '../../i18n/t'
import { IconPlaque } from './IconPlaque'
import { Plaque } from './Plaque'
import { Flake } from './Working'
import { useNotices, type NoticeItem } from './notices'
import styles from './PlacardStack.module.css'

function PlacardRow({ item }: { item: NoticeItem }) {
  const t = useT()
  const dismiss = useNotices((s) => s.dismiss)
  const setPaused = useNotices((s) => s.setPaused)
  const triggerUndo = useNotices((s) => s.triggerUndo)
  const triggerAction = useNotices((s) => s.triggerAction)
  const remainingRef = useRef(item.durationMs)
  const startedAtRef = useRef(Date.now())

  useEffect(() => {
    if (item.durationMs <= 0 || item.paused) return
    startedAtRef.current = Date.now()
    const timer = window.setTimeout(() => {
      dismiss(item.id)
    }, remainingRef.current)
    return () => {
      const elapsed = Date.now() - startedAtRef.current
      remainingRef.current = Math.max(0, remainingRef.current - elapsed)
      window.clearTimeout(timer)
    }
  }, [item.id, item.durationMs, item.paused, dismiss])

  return (
    <div
      role="status"
      data-tone={item.tone}
      className={['l-cut', styles.placard, item.paused ? styles.paused : ''].filter(Boolean).join(' ')}
      onMouseEnter={() => setPaused(item.id, true)}
      onMouseLeave={() => setPaused(item.id, false)}
      onFocusCapture={() => setPaused(item.id, true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(item.id, false)
      }}
    >
      <Flake tone={item.tone} background="var(--lithic-stone3)" />
      <div className={styles.copy}>
        <span className={['l-type-label', styles.title].join(' ')}>{item.title}</span>
        {item.detail ? <span className={['l-type-caption', styles.detail].join(' ')}>{item.detail}</span> : null}
      </div>
      <div className={styles.actions}>
        {item.action && item.actionLabel ? (
          <Plaque kind="tonal" size="small" onClick={() => void triggerAction(item.id)}>
            {item.actionLabel}
          </Plaque>
        ) : null}
        {item.undo ? (
          <Plaque kind="tonal" size="small" icon="undo" onClick={() => void triggerUndo(item.id)}>
            {item.undoLabel ?? t('Undo')}
          </Plaque>
        ) : null}
        <IconPlaque kind="quiet" size="small" icon="close" label={t('Dismiss')} onClick={() => dismiss(item.id)} />
      </div>
      {item.durationMs > 0 ? (
        <div className={styles.blade} aria-hidden="true">
          <div className={styles.bladeFill} style={{ ['--drain-ms' as string]: `${item.durationMs}ms` }} />
        </div>
      ) : null}
    </div>
  )
}

export function PlacardStack() {
  const items = useNotices((s) => s.items)
  if (items.length === 0) return null

  return (
    <div className={styles.stack} aria-live="polite" aria-atomic="false">
      {items.map((item) => (
        <PlacardRow key={item.id} item={item} />
      ))}
    </div>
  )
}
