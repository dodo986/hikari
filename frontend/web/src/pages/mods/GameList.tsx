import { useState } from 'react'
import { chooseModsFolder } from '../../daemon/modsLink'
import { useDaemon } from '../../daemon/store'
import type { Game, ModsGame } from '../../daemon/types'
import { useT } from '../../i18n/t'
import { GameArt } from '../../components/GameArt'
import { Claim } from '../../components/lithic/Claim'
import { Empty } from '../../components/lithic/Empty'
import { Plaque } from '../../components/lithic/Plaque'
import { GroupHeader, RowList, Tablet } from '../../components/lithic/Tablet'

export interface GameListProps {
  selectedId?: string
  onOpen: (game: ModsGame) => void
  onNote: (message: string) => void
  onFailed: (message: string) => void
}

export function profileOf(game: ModsGame, chosen: Record<string, string>): string {
  return chosen[game.id] ?? game.deployed_profile ?? game.profiles[0] ?? ''
}

export function GameList({ selectedId, onOpen, onNote, onFailed }: GameListProps) {
  const t = useT()
  const games = useDaemon((state) => state.mods.games)
  const status = useDaemon((state) => state.mods.status)
  const library = useDaemon((state) => state.games)
  const [showUnconfigured, setShowUnconfigured] = useState(false)

  const deployed = games.filter((g) => g.configured && g.deploy_active)
  const ready = games.filter((g) => g.configured && !g.deploy_active)
  const rest = games.filter((g) => !g.configured)

  const art = (id: string): Game | undefined => library.find((game) => game.id === id)

  const setFolder = (game: ModsGame) =>
    chooseModsFolder(game, t('Choose the game folder'), t('Folder saved'), onNote, onFailed)

  if (games.length === 0) {
    return (
      <Empty
        icon="extension"
        title={status?.available ? t('No moddable titles detected') : t('Modding backend unavailable')}
        body={
          status?.available
            ? t('Installed supported titles appear here automatically.')
            : status?.reason
        }
      />
    )
  }

  const renderConfigured = (game: ModsGame) => {
    const cover = art(game.id)
    const active = game.id === selectedId
    return (
      <Tablet
        key={game.id}
        selected={active}
        tone={game.deploy_active ? 'alive' : 'idle'}
        title={game.name}
        subtitle={[profileOf(game, {}), game.nexus_domain || t('No Nexus domain')].filter(Boolean).join(' · ')}
        mark={cover ? <GameArt game={cover} variant="thumb" width={88} /> : undefined}
        icon={cover ? undefined : 'extension'}
        badge={game.deploy_active ? <Claim tone="alive">{t('Deployed')}</Claim> : undefined}
        onClick={() => onOpen(game)}
      />
    )
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--lithic-space-s3)' }}>
      {deployed.length > 0 ? (
        <RowList ariaLabel={t('Deployed games')}>
          <GroupHeader label={t('Deployed')} count={deployed.length} />
          {deployed.map(renderConfigured)}
        </RowList>
      ) : null}

      {ready.length > 0 ? (
        <RowList ariaLabel={t('Ready to mod')}>
          <GroupHeader label={t('Ready to mod')} count={ready.length} />
          {ready.map(renderConfigured)}
        </RowList>
      ) : null}

      {rest.length > 0 ? (
        <div style={{ display: 'grid', gap: 'var(--lithic-space-s2)' }}>
          <GroupHeader
            label={t('Needs folder')}
            count={rest.length}
            trailing={
              <Plaque kind="quiet" size="small" onClick={() => setShowUnconfigured((v) => !v)}>
                {showUnconfigured ? t('Hide') : t('Show')}
              </Plaque>
            }
          />
          {showUnconfigured ? (
            <RowList ariaLabel={t('Games needing a folder')}>
              {rest.map((game) => (
                <Tablet
                  key={game.id}
                  compact
                  tone="attention"
                  selected={game.id === selectedId}
                  title={game.name}
                  subtitle={game.store?.toUpperCase()}
                  onClick={() => onOpen(game)}
                  trailing={
                    <Plaque
                      kind="line"
                      size="small"
                      onClick={() => void setFolder(game)}
                    >
                      {t('Set folder')}
                    </Plaque>
                  }
                />
              ))}
            </RowList>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
