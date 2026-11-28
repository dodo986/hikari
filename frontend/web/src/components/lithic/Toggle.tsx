import styles from './Toggle.module.css'

export interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}

export function Toggle({ checked, onChange, label, disabled = false, className }: ToggleProps) {
  return (
    <span className={['l-focus-ring', styles.ring, className ?? ''].filter(Boolean).join(' ')}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={['l-cut', styles.track].join(' ')}
        onClick={() => onChange(!checked)}
      >
        <span className={['l-cut', styles.knob].join(' ')} />
      </button>
    </span>
  )
}
