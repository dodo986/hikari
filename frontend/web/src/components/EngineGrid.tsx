import type { EngineStatus } from '../daemon/types'
import { useT } from '../i18n/t'
import { Claim } from './lithic/Claim'
import { Slab } from './lithic/Slab'

const ORDER = ['legendary', 'gogdl', 'nile', 'comet', 'umu', 'wine']

const PURPOSE: Record<string, string> = {
  legendary: 'Epic Games store, library and installs',
  gogdl: 'GOG store, library and installs',
  nile: 'Amazon Games store, library and installs',
  comet: 'GOG achievements and cloud saves in game',
  umu: 'Runs Windows games through Proton',
  wine: 'Runs Windows games through Wine',
}

export interface EngineGridProps {
  engines: Record<string, EngineStatus> | undefined
}

function detail(engine: EngineStatus | undefined): { text: string; mono: boolean } {
  if (!engine?.available) return { text: 'Not installed', mono: false }
  const version = engine.version?.trim() ?? ''
  if (version && !version.toLowerCase().startsWith('usage:')) return { text: version, mono: true }
  if (engine.path) return { text: engine.path, mono: true }
  return { text: 'Installed', mono: true }
}

export function EngineGrid({ engines }: EngineGridProps) {
  const t = useT()

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 'var(--lithic-space-s3)',
      }}
    >
      {ORDER.map((name) => {
        const engine = engines?.[name]
        const info = detail(engine)
        const ready = Boolean(engine?.available)
        return (
          <Slab
            key={name}
            compact
            title={name}
            actions={<Claim tone={ready ? 'alive' : 'failed'}>{ready ? t('Ready') : t('Missing')}</Claim>}
          >
            <p className="l-type-detail" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
              {t(PURPOSE[name] ?? '')}
            </p>
            <span
              className={info.mono ? 'l-type-mono' : 'l-type-caption'}
              style={{
                color: ready ? 'var(--lithic-fg3)' : 'var(--lithic-jasper)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={info.text}
            >
              {t(info.text)}
            </span>
          </Slab>
        )
      })}
    </div>
  )
}
