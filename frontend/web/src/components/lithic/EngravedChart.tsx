import type { CSSProperties } from 'react'
import type { MineralTone } from '../../theme/palette'
import styles from './EngravedChart.module.css'

export interface ChartDatum {
  key: string
  label: string
  value: number
  displayValue?: string
  tone?: MineralTone
  color?: string
}

export interface EngravedChartProps {
  data: ChartDatum[]
  className?: string
  ariaLabel?: string
}

export function EngravedChart({ data, className, ariaLabel }: EngravedChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value))

  return (
    <div
      className={[styles.chart, className ?? ''].filter(Boolean).join(' ')}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
    >
      <div className={styles.plot}>
        {data.map((datum, index) => {
          const pct = datum.value > 0 ? Math.max(8, Math.round((datum.value / max) * 100)) : 0
          return (
            <div
              key={datum.key}
              className={styles.col}
              data-tone={datum.tone}
              style={{ ['--bar-idx' as string]: index } as CSSProperties}
            >
              <span className={['l-type-mono l-numeric', styles.val].join(' ')}>
                {datum.displayValue ?? datum.value}
              </span>
              <div className={styles.barWrap}>
                <div
                  className={['l-hatch', styles.bar, datum.value <= 0 ? styles.barEmpty : '']
                    .filter(Boolean)
                    .join(' ')}
                  style={{
                    height: `${pct}%`,
                    ...(datum.color
                      ? {
                          ['--chart-accent' as string]: datum.color,
                          ['--l-hatch-color' as string]: datum.color,
                        }
                      : {}),
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
      <div className={styles.tickRow}>
        {data.map((datum) => (
          <span key={datum.key} className={['l-type-caption', styles.labelCol].join(' ')} title={datum.label}>
            {datum.label}
          </span>
        ))}
      </div>
    </div>
  )
}
