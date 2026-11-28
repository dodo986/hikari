import type { MineralTone } from '../../theme/palette'
import styles from './Blade.module.css'

export interface BladeProgressProps {
  value?: number | null
  indeterminate?: boolean
  tone?: MineralTone
  label?: string
  className?: string
}

export function BladeProgress({
  value,
  indeterminate = false,
  tone = 'becoming',
  label,
  className,
}: BladeProgressProps) {
  const isIndeterminate = indeterminate || value === null || value === undefined || Number.isNaN(value)
  const pct = isIndeterminate ? 0 : Math.max(0, Math.min(100, value))

  return (
    <div
      className={['l-cut', styles.track, className ?? ''].filter(Boolean).join(' ')}
      data-tone={tone}
      role="progressbar"
      aria-label={label}
      aria-valuemin={isIndeterminate ? undefined : 0}
      aria-valuemax={isIndeterminate ? undefined : 100}
      aria-valuenow={isIndeterminate ? undefined : Math.round(pct)}
    >
      {isIndeterminate ? (
        <div className={styles.indeterminate} />
      ) : (
        <div className={styles.fill} style={{ width: `${pct}%` }}>
          {pct > 2 && pct < 100 ? <span className={styles.marker} /> : null}
        </div>
      )}
    </div>
  )
}

export interface MeterSegment {
  key: string
  label: string
  value: number
  displayValue?: string
  tone?: MineralTone
  color?: string
}

export interface BladeMeterProps {
  segments: MeterSegment[]
  total?: number
  className?: string
}

export function BladeMeter({ segments, total, className }: BladeMeterProps) {
  const visible = segments.filter((seg) => seg.value > 0)
  const sum = total ?? visible.reduce((acc, seg) => acc + seg.value, 0)

  return (
    <div className={[styles.meter, className ?? ''].filter(Boolean).join(' ')}>
      <div className={['l-cut', styles.meterTrack].join(' ')}>
        {visible.map((seg) => {
          const pct = sum > 0 ? (seg.value / sum) * 100 : 0
          return (
            <div
              key={seg.key}
              className={styles.segment}
              data-tone={seg.tone}
              style={{
                width: `${pct}%`,
                ...(seg.color ? { ['--segment-color' as string]: seg.color } : {}),
              }}
              title={`${seg.label}: ${seg.displayValue ?? seg.value}`}
            />
          )
        })}
      </div>
      <div className={styles.legend}>
        {visible.map((seg) => (
          <span
            key={seg.key}
            className={[styles.legendItem, 'l-type-caption'].join(' ')}
            data-tone={seg.tone}
          >
            <span
              className={styles.swatch}
              style={seg.color ? { ['--segment-color' as string]: seg.color } : undefined}
            />
            <span>{seg.label}</span>
            <span className="l-type-mono l-numeric">{seg.displayValue ?? seg.value}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
