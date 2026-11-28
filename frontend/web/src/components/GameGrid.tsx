import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { gameKey, useDaemon } from '../daemon/store'
import type { Game } from '../daemon/types'
import { useTheme } from '../theme/palette'
import { GameTile } from './GameTile'
import styles from './GameGrid.module.css'

export interface GameGridProps {
  games: Game[]
}

export function GameGrid({ games }: GameGridProps) {
  const installs = useDaemon((s) => s.installs)
  const running = useDaemon((s) => s.running)
  const reduceMotion = useTheme((s) => s.reduceMotion)
  const gridRef = useRef<HTMLDivElement>(null)
  const refs = useRef<Map<string, HTMLDivElement>>(new Map())
  const boxes = useRef<Map<string, { left: number; top: number }>>(new Map())

  useLayoutEffect(() => {
    const gridRect = gridRef.current?.getBoundingClientRect()
    const baseLeft = gridRect?.left ?? 0
    const baseTop = gridRect?.top ?? 0
    const nextBoxes = new Map<string, { left: number; top: number }>()
    for (const [key, node] of refs.current) {
      const rect = node.getBoundingClientRect()
      nextBoxes.set(key, { left: rect.left - baseLeft, top: rect.top - baseTop })
    }
    if (!reduceMotion && boxes.current.size > 0) {
      for (const [key, next] of nextBoxes) {
        const prev = boxes.current.get(key)
        const node = refs.current.get(key)
        if (!prev || !node) continue
        const dx = prev.left - next.left
        const dy = prev.top - next.top
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
        node.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
          { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        )
      }
    }
    boxes.current = nextBoxes
  }, [games, reduceMotion])

  return (
    <div ref={gridRef} className={styles.grid}>
      {games.map((game, index) => {
        const key = gameKey(game.store, game.id)
        return (
          <div
            key={key}
            ref={(el) => {
              if (el) refs.current.set(key, el)
              else refs.current.delete(key)
            }}
            style={{ ['--stagger' as string]: index } as CSSProperties}
            className={styles.item}
          >
            <GameTile game={game} install={installs[key]} running={running[key]} />
          </div>
        )
      })}
    </div>
  )
}
