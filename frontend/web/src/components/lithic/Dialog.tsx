import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useT } from '../../i18n/t'
import { IconPlaque } from './IconPlaque'
import { Plaque } from './Plaque'
import { useConfirmStore } from './confirmStore'
import styles from './Dialog.module.css'

export interface DialogProps {
  open: boolean
  title: string
  kicker?: string
  wide?: boolean
  onClose: () => void
  actions?: ReactNode
  children: ReactNode
}

export function Dialog({
  open,
  title,
  kicker,
  wide = false,
  onClose,
  actions,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const t = useT()

  useLayoutEffect(() => {
    if (!open) return
    const dialog = ref.current
    if (!dialog) return
    const active = document.activeElement
    prevFocusRef.current = active instanceof HTMLElement && !dialog.contains(active) ? active : null
    if (!dialog.open) dialog.showModal()

    return () => {
      if (dialog.open) dialog.close()
      const prev = prevFocusRef.current
      prevFocusRef.current = null
      if (prev && prev.isConnected) {
        queueMicrotask(() => {
          if (prev.isConnected) prev.focus()
        })
      }
    }
  }, [open])

  useEffect(() => {
    const dialog = ref.current
    if (!open && dialog?.open) dialog.close()
  }, [open])

  if (!open) return null

  return (
    <dialog
      ref={ref}
      className={[styles.dialog, wide ? styles.wide : ''].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      <div className={['l-cut', styles.surface].join(' ')}>
        <header className={styles.head}>
          <div className={styles.heading}>
            {kicker ? <span className={['l-type-mono l-spaced-caps', styles.kicker].join(' ')}>{kicker}</span> : null}
            <h2 id={titleId} className={['l-type-section', styles.title].join(' ')}>
              {title}
            </h2>
          </div>
          <IconPlaque kind="quiet" icon="close" label={t('Close')} onClick={onClose} />
        </header>
        <div className={['l-scroll', styles.body].join(' ')}>{children}</div>
        {actions ? <footer className={styles.actions}>{actions}</footer> : null}
      </div>
    </dialog>
  )
}

export function ConfirmHost() {
  const t = useT()
  const current = useConfirmStore((s) => s.current)
  const answer = useConfirmStore((s) => s.answer)

  if (!current) return null

  return (
    <Dialog
      open
      title={current.title}
      onClose={() => answer(false)}
      actions={
        <>
          <Plaque kind="quiet" onClick={() => answer(false)}>
            {current.cancelLabel ?? t('Cancel')}
          </Plaque>
          <Plaque kind={current.danger ? 'danger' : 'gold'} onClick={() => answer(true)}>
            {current.confirmLabel}
          </Plaque>
        </>
      }
    >
      <p className="l-type-body" style={{ margin: 0 }}>
        {current.body}
      </p>
    </Dialog>
  )
}

export { styles as dialogLayoutStyles }
