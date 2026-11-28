import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Glyph } from './Glyph'
import styles from './Picker.module.css'

export interface PickerOption<T extends string> {
  value: T
  label: string
  detail?: string
}

export interface PickerProps<T extends string> {
  value: T
  options: readonly PickerOption<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  placeholder?: string
  disabled?: boolean
  wide?: boolean
  className?: string
}

export function Picker<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  disabled = false,
  wide = false,
  className,
}: PickerProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([])
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number; openUp: boolean }>({
    top: 0,
    left: 0,
    width: 220,
    maxHeight: 320,
    openUp: false,
  })

  const selected = options.find((opt) => opt.value === value)

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const updatePosition = () => {
      if (!triggerRef.current) return
      const rect = triggerRef.current.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, 220), Math.max(220, window.innerWidth - 16))
      const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 16)
      const spaceAbove = Math.max(0, rect.top - 16)
      const openUp = spaceBelow < 180 && spaceAbove > spaceBelow
      const available = openUp ? spaceAbove : spaceBelow
      const maxHeight = Math.max(48, Math.min(320, Math.floor(available)))
      const measured = menuRef.current?.scrollHeight ?? 220
      const menuHeight = Math.min(measured, maxHeight)
      const top = openUp
        ? Math.max(8, rect.top - menuHeight - 8)
        : Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - menuHeight - 8))
      const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8))
      setPos({ top, left, width, maxHeight, openUp })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, options, value])

  useLayoutEffect(() => {
    if (!open) return
    const idx = options.findIndex((o) => o.value === value)
    setCursor(idx >= 0 ? idx : 0)
  }, [open, options, value])

  useEffect(() => {
    if (!open) return
    optionRefs.current[cursor]?.scrollIntoView({ block: 'nearest' })
  }, [open, cursor])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as Node | null
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) return

      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
        return
      }
      if (options.length === 0) return
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setCursor((c) => (c + 1) % options.length)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setCursor((c) => (c - 1 + options.length) % options.length)
      } else if (event.key === 'Home') {
        event.preventDefault()
        setCursor(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setCursor(options.length - 1)
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        const picked = options[cursor]
        if (picked) onChange(picked.value)
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('focusin', onFocusIn)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, options, cursor, onChange])

  const activeOptionId = open && options[cursor] ? `${listboxId}-opt-${cursor}` : undefined

  return (
    <div
      className={[styles.wrap, wide ? styles.wide : '', className ?? ''].filter(Boolean).join(' ')}
      data-l-popover-open={open ? 'true' : undefined}
    >
      <span className={['l-focus-ring', styles.ring].join(' ')}>
        <button
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-label={ariaLabel}
          disabled={disabled}
          className={['l-cut', 'l-pill-56', styles.trigger].join(' ')}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className={styles.triggerLabel}>{selected?.label ?? placeholder ?? ''}</span>
          <Glyph name="expand_more" size={20} className={[styles.arrow, open ? styles.arrowOpen : ''].filter(Boolean).join(' ')} />
        </button>
      </span>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              data-open-up={pos?.openUp ? 'true' : undefined}
              aria-label={ariaLabel}
              className={['l-cut', 'l-scroll', styles.menu].join(' ')}
              style={{
                top: pos.top,
                left: pos.left,
                inlineSize: pos.width,
                maxBlockSize: `${pos.maxHeight}px`,
              }}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value
                const isActive = idx === cursor
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el
                    }}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={isSelected}
                    className={[
                      'l-cut',
                      styles.item,
                      isActive ? styles.itemActive : '',
                      isSelected ? styles.itemSelected : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onMouseEnter={() => setCursor(idx)}
                    onClick={() => {
                      onChange(opt.value)
                      setOpen(false)
                      triggerRef.current?.focus()
                    }}
                  >
                    <span>
                      <span>{opt.label}</span>
                      {opt.detail ? (
                        <span className={['l-type-caption', styles.itemMeta].join(' ')}>{opt.detail}</span>
                      ) : null}
                    </span>
                    {isSelected ? <Glyph name="check" size={18} /> : null}
                  </button>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
