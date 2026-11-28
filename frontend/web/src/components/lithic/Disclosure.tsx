import { useState, type ReactNode } from 'react'
import { Glyph } from './Glyph'
import styles from './Disclosure.module.css'

export interface DisclosureProps {
  label: string
  meta?: string
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  children: ReactNode
}

export function Disclosure({
  label,
  meta,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className,
  children,
}: DisclosureProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen)
  const open = controlledOpen ?? internalOpen

  const toggle = () => {
    const next = !open
    if (controlledOpen === undefined) setInternalOpen(next)
    onOpenChange?.(next)
  }

  return (
    <div className={[styles.root, open ? styles.open : '', className ?? ''].filter(Boolean).join(' ')}>
      <span className={['l-focus-ring', styles.ring].join(' ')}>
        <button
          type="button"
          aria-expanded={open}
          className={['l-cut', styles.trigger].join(' ')}
          onClick={toggle}
        >
          <span className={styles.left}>
            <Glyph name="chevron_right" size={19} className={styles.arrow} />
            <span className="l-type-label">{label}</span>
          </span>
          {meta ? <span className="l-type-caption">{meta}</span> : null}
        </button>
      </span>
      <div
        className={styles.bodyWrap}
        aria-hidden={!open}
        inert={!open}
      >
        <div className={styles.bodyClip}>
          <div className={styles.body}>{children}</div>
        </div>
      </div>
    </div>
  )
}
