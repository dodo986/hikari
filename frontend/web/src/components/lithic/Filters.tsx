import { Glyph } from './Glyph'
import styles from './Filters.module.css'

export interface FilterChip<T extends string> {
  value: T
  label: string
  count?: number
  icon?: string
}

export interface FiltersProps<T extends string> {
  value: T
  items: readonly FilterChip<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  className?: string
}

export function Filters<T extends string>({
  value,
  items,
  onChange,
  ariaLabel,
  className,
}: FiltersProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={[styles.strip, className ?? ''].filter(Boolean).join(' ')}>
      {items.map((item) => {
        const active = item.value === value
        return (
          <span key={item.value} className={['l-focus-ring', styles.chipWrap].join(' ')}>
            <button
              type="button"
              data-testid={`chip-${item.value}`}
              aria-pressed={active}
              className={['l-cut', 'l-pill-56', styles.chip].join(' ')}
              onClick={() => onChange(item.value)}
            >
              {item.icon ? <Glyph name={item.icon} size={16} /> : null}
              <span>{item.label}</span>
              {typeof item.count === 'number' ? (
                <span className={['l-type-mono l-numeric', styles.count].join(' ')}>{item.count}</span>
              ) : null}
            </button>
          </span>
        )
      })}
    </div>
  )
}
