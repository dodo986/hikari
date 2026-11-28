import { useState, type ReactNode } from 'react'
import { useT } from '../../i18n/t'
import { IconPlaque } from './IconPlaque'
import styles from './Facts.module.css'

export interface FactItem {
  label: string
  value: string | number | null | undefined | ReactNode
  mono?: boolean
  copyText?: string
}

export interface FactsProps {
  items: readonly FactItem[]
  className?: string
}

export function Facts({ items, className }: FactsProps) {
  const t = useT()
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const visible = items.filter(
    (item) => item.value !== null && item.value !== undefined && item.value !== '',
  )

  const copy = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedIdx(idx)
      window.setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 1500)
    } catch {
      // Clipboard may be unavailable outside user activation in headless environments.
    }
  }

  return (
    <dl className={[styles.list, className ?? ''].filter(Boolean).join(' ')}>
      {visible.map((item, idx) => (
        <div key={item.label} className={styles.row}>
          <dt className={['l-type-caption', styles.label].join(' ')}>{item.label}</dt>
          <dd className={[styles.value, item.mono ? styles.mono : 'l-type-body'].join(' ')}>
            {item.value}
          </dd>
          {item.copyText ? (
            <IconPlaque
              kind="quiet"
              size="small"
              icon={copiedIdx === idx ? 'check' : 'content_copy'}
              label={copiedIdx === idx ? t('Copied') : t('Copy')}
              onClick={() => void copy(idx, item.copyText!)}
            />
          ) : (
            <span />
          )}
        </div>
      ))}
    </dl>
  )
}
