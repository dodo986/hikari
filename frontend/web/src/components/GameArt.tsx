import { useEffect, useState } from 'react'
import { artUrl } from '../daemon/endpoint'
import type { Game } from '../daemon/types'
import { StoreIcon } from './StoreIcon'
import styles from './GameArt.module.css'

export interface GameArtProps {
  game: Game
  variant?: 'cover' | 'banner' | 'thumb'
  width?: number
  className?: string
  imgClassName?: string
}

export function GameArt({ game, variant = 'cover', width = 420, className, imgClassName }: GameArtProps) {
  const [failed, setFailed] = useState(false)
  const raw =
    game.artwork_local?.cover ??
    game.artwork_local?.square ??
    game.artwork?.cover ??
    game.artwork?.square
  const src = artUrl(raw, width)

  useEffect(() => {
    setFailed(false)
  }, [src])

  return (
    <div className={['l-cut', styles.frame, styles[variant], className ?? ''].filter(Boolean).join(' ')}>
      <div className={styles.media}>
        {src && !failed ? (
          <img
            src={src}
            alt={variant === 'thumb' ? '' : game.title}
            loading="lazy"
            onError={() => setFailed(true)}
            className={[styles.img, imgClassName ?? ''].filter(Boolean).join(' ')}
          />
        ) : (
          <div className={['l-hatch', styles.fallback].join(' ')}>
            {variant === 'thumb' ? (
              <StoreIcon store={game.store} size={16} />
            ) : (
              <>
                <div className={styles.fallbackHead}>
                  <StoreIcon store={game.store} size={15} />
                  <span className="l-type-mono-sm l-spaced-caps">{game.store}</span>
                </div>
                <span className={['l-type-title', styles.fallbackTitle].join(' ')}>{game.title}</span>
              </>
            )}
          </div>
        )}
      </div>
      <span className={styles.tickTl} aria-hidden="true" />
      <span className={styles.tickBr} aria-hidden="true" />
    </div>
  )
}
