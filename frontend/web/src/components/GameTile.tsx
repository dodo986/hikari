import type { CSSProperties } from 'react'
import { useT } from '../i18n/t'
import type { Game, GameStateEvent, InstallProgress } from '../daemon/types'
import { href } from '../router'
import type { MineralTone } from '../theme/palette'
import { BladeProgress } from './lithic/Blade'
import { Glyph } from './lithic/Glyph'
import { GameArt } from './GameArt'
import { StoreIcon } from './StoreIcon'
import styles from './GameTile.module.css'

export interface GameTileProps {
  game: Game
  install?: InstallProgress
  running?: GameStateEvent
}

export function toneForGame(
  game: Game,
  install?: InstallProgress,
  running?: GameStateEvent,
): MineralTone {
  if (running) return 'alive'
  if (install?.state === 'failed') return 'failed'
  if (install) return 'becoming'
  if (game.update_available) return 'attention'
  if (game.installed) return 'alive'
  return 'idle'
}

export function GameTile({ game, install, running }: GameTileProps) {
  const t = useT()
  const tone = toneForGame(game, install, running)

  const notchColor =
    tone === 'alive'
      ? 'var(--lithic-jade)'
      : tone === 'becoming'
        ? 'var(--lithic-lapis)'
        : tone === 'attention'
          ? 'var(--lithic-amber)'
          : tone === 'failed'
            ? 'var(--lithic-jasper)'
            : null

  let stateText = game.installed ? game.install_size || t('Installed') : t('Available')
  if (running) stateText = t('Running')
  else if (install?.state === 'failed') stateText = t('Failed')
  else if (install) {
    stateText = typeof install.percent === 'number' ? `${Math.round(install.percent)}%` : t('Installing')
  } else if (game.update_available) {
    stateText = t('Update')
  }

  return (
    <div className={['l-focus-ring', styles.ring].join(' ')}>
      <a
        href={href({ page: 'game', store: game.store, id: game.id })}
        data-testid="tile"
        data-store={game.store}
        data-title={game.title}
        data-tone={tone}
        className={['l-cut', notchColor ? 'l-notch' : '', styles.card].filter(Boolean).join(' ')}
        style={notchColor ? ({ '--l-notch-color': notchColor } as CSSProperties) : undefined}
      >
        <div className={styles.artWrap}>
          <GameArt game={game} variant="cover" imgClassName={styles.artImg} />
          {install && install.state !== 'failed' ? (
            <BladeProgress
              value={install.percent}
              tone="becoming"
              label={t('Install progress')}
              className={styles.progressBar}
            />
          ) : null}
        </div>
        <div className={styles.meta}>
          <div className={styles.titleRow}>
            <h3 className={['l-type-title', styles.title].join(' ')}>{game.title}</h3>
            {game.favorite ? <Glyph name="star" size={16} filled className={styles.fav} /> : null}
          </div>
          <div className={styles.foot}>
            <span className={styles.storeTag}>
              <StoreIcon store={game.store} size={13} />
              <span className="l-type-mono-sm l-spaced-caps">{game.store}</span>
            </span>
            <span className={['l-type-mono-sm l-numeric', styles.status].join(' ')}>{stateText}</span>
          </div>
        </div>
      </a>
    </div>
  )
}
