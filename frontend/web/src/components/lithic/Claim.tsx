import type { ReactNode } from 'react'
import type { MineralTone } from '../../theme/palette'
import { Glyph } from './Glyph'
import { Flake } from './Working'
import styles from './Claim.module.css'

export interface ClaimProps {
  tone?: MineralTone
  icon?: string
  flake?: boolean
  mono?: boolean
  background?: string
  className?: string
  children: ReactNode
}

export function Claim({
  tone = 'idle',
  icon,
  flake = true,
  mono = false,
  background,
  className,
  children,
}: ClaimProps) {
  return (
    <span
      className={['l-cut', styles.claim, mono ? styles.mono : '', className ?? ''].filter(Boolean).join(' ')}
      data-tone={tone}
    >
      {icon ? <Glyph name={icon} size={14} /> : flake ? <Flake tone={tone} background={background} /> : null}
      <span>{children}</span>
    </span>
  )
}
