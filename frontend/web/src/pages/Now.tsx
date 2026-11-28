import { useMemo, useState } from 'react'
import { launchWith, refreshAll, stopGame } from '../daemon/api'
import { refreshAuth, refreshLibrary, refreshStatus } from '../daemon/link'
import { gameKey, useDaemon } from '../daemon/store'
import type { Game } from '../daemon/types'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { day } from '../lib/format'
import { href, navigate } from '../router'
import { PAGE_SPECS } from '../theme/registry'
import { GameArt } from '../components/GameArt'
import { StoreIcon } from '../components/StoreIcon'
import { BladeMeter, BladeProgress } from '../components/lithic/Blade'
import { Claim } from '../components/lithic/Claim'
import { Empty } from '../components/lithic/Empty'
import { EngravedChart } from '../components/lithic/EngravedChart'
import { pushNotice } from '../components/lithic/notices'
import { Plaque } from '../components/lithic/Plaque'
import { Section } from '../components/lithic/Section'
import { Slab } from '../components/lithic/Slab'
import { RowList, Tablet } from '../components/lithic/Tablet'
import { SheetPage } from '../components/sheet/SheetPage'
import { AddGameDialog } from './AddGameDialog'
import styles from './Now.module.css'

const STORE_COLORS: Record<string, string> = {
  epic: 'var(--lithic-fg)',
  gog: 'var(--lithic-lapis)',
  amazon: 'var(--lithic-amber)',
  steam: 'var(--lithic-jade)',
  local: 'var(--lithic-gold)',
}

export function Now() {
  const t = useT()
  const games = useDaemon((s) => s.games)
  const installs = useDaemon((s) => s.installs)
  const running = useDaemon((s) => s.running)
  const auth = useDaemon((s) => s.auth)
  const status = useDaemon((s) => s.status)
  const [refreshing, setRefreshing] = useState(false)
  const [launchingKeys, setLaunchingKeys] = useState<Set<string>>(() => new Set())
  const [addOpen, setAddOpen] = useState(false)

  const syncAll = async () => {
    setRefreshing(true)
    let refreshError: unknown = null
    try {
      try {
        await refreshAll()
      } catch (error) {
        refreshError = error
      }
      await Promise.all([refreshLibrary(), refreshAuth(), refreshStatus()])
      if (refreshError) throw refreshError
      pushNotice({ tone: 'alive', title: t('Library refreshed') })
    } catch (error) {
      pushNotice({ tone: 'failed', title: t('Refresh failed'), detail: errorMessage(error) })
    } finally {
      setRefreshing(false)
    }
  }

  const featured = useMemo<Game | null>(() => {
    const runningGame = games.find((g) => Boolean(running[gameKey(g.store, g.id)]))
    if (runningGame) return runningGame
    const installingGame = games.find((g) => Boolean(installs[gameKey(g.store, g.id)]))
    if (installingGame) return installingGame
    const recent = games
      .filter((g) => g.installed && g.last_played)
      .sort((a, b) => (b.last_played ?? '').localeCompare(a.last_played ?? ''))[0]
    if (recent) return recent
    const fav = games.find((g) => g.installed && g.favorite)
    if (fav) return fav
    return games.find((g) => g.installed) ?? games[0] ?? null
  }, [games, running, installs])

  const updatesCount = useMemo(() => games.filter((g) => g.update_available).length, [games])
  const installedCount = useMemo(() => games.filter((g) => g.installed).length, [games])
  const failedInstalls = useMemo(
    () => Object.values(installs).filter((item) => item.state === 'failed'),
    [installs],
  )
  const activeInstalls = useMemo(
    () => Object.values(installs).filter((item) => item.state !== 'failed'),
    [installs],
  )
  const runningList = useMemo(() => Object.values(running), [running])
  const signedInCount = useMemo(() => Object.values(auth).filter((s) => s.logged_in).length, [auth])

  const storeBreakdown = useMemo(() => {
    const counts = new Map<string, number>()
    for (const game of games) {
      const s = game.store.toLowerCase()
      counts.set(s, (counts.get(s) ?? 0) + 1)
    }
    return ['epic', 'gog', 'amazon', 'steam', 'local']
      .map((key) => ({
        key,
        label: key.toUpperCase(),
        value: counts.get(key) ?? 0,
        color: STORE_COLORS[key],
      }))
      .filter((entry) => entry.value > 0)
  }, [games])

  const quickShelf = useMemo(() => {
    const picked = games
      .filter((g) => g.installed)
      .sort((a, b) => {
        if (Boolean(a.favorite) !== Boolean(b.favorite)) return a.favorite ? -1 : 1
        return (b.last_played ?? '').localeCompare(a.last_played ?? '')
      })
    return picked.slice(0, 5)
  }, [games])

  const engineStats = useMemo(() => {
    const entries = Object.values(status?.engines ?? {})
    const ready = entries.filter((e) => e.available).length
    return { ready, total: entries.length }
  }, [status])

  const playOrStop = async (game: Game) => {
    const k = gameKey(game.store, game.id)
    setLaunchingKeys((prev) => new Set(prev).add(k))
    try {
      if (running[k]) {
        await stopGame({ store: game.store, id: game.id })
        pushNotice({ tone: 'idle', title: t('Stop requested'), detail: game.title })
      } else {
        await launchWith({ store: game.store, id: game.id })
        pushNotice({ tone: 'alive', title: t('Launching'), detail: game.title })
      }
    } catch (error) {
      pushNotice({ tone: 'failed', title: game.title, detail: errorMessage(error) })
    } finally {
      setLaunchingKeys((prev) => {
        const next = new Set(prev)
        next.delete(k)
        return next
      })
    }
  }

  const featuredKey = featured ? gameKey(featured.store, featured.id) : ''
  const featuredRun = featuredKey ? running[featuredKey] : undefined
  const featuredInstall = featuredKey ? installs[featuredKey] : undefined
  const featuredTone = featuredRun
    ? 'alive'
    : featuredInstall?.state === 'failed'
      ? 'failed'
      : featuredInstall
        ? 'becoming'
        : featured?.update_available
          ? 'attention'
          : featured?.installed
            ? 'alive'
            : 'idle'

  const needsAttention = updatesCount > 0 || failedInstalls.length > 0 || signedInCount === 0

  return (
    <SheetPage
      spec={PAGE_SPECS.now}
      badge={
        games.length > 0 ? (
          <Claim tone="alive" mono>
            {`${installedCount} / ${games.length} ${t('installed')}`}
          </Claim>
        ) : undefined
      }
      actions={
        <>
          <Plaque kind="quiet" size="small" icon="refresh" busy={refreshing} onClick={() => void syncAll()}>
            {t('Refresh')}
          </Plaque>
          <Plaque kind="line" size="small" icon="add" onClick={() => setAddOpen(true)}>
            {t('Add local game')}
          </Plaque>
        </>
      }
    >
      {featured ? (
        <div className={styles.heroGrid}>
          <Slab
            tone={featuredTone === 'idle' ? undefined : featuredTone}
            actions={
              <Claim tone={featuredTone}>
                {featuredRun
                  ? t('Running')
                  : featuredInstall?.state === 'failed'
                    ? t('Install failed')
                    : featuredInstall
                      ? t('Installing')
                      : featured.update_available
                        ? t('Update ready')
                        : featured.installed
                          ? t('Ready to launch')
                          : t('In catalogue')}
              </Claim>
            }
          >
            <div className={styles.featuredInner}>
              <div className={styles.featuredArt}>
                <GameArt game={featured} variant="cover" />
              </div>
              <div className={styles.featuredCopy}>
                <span className="l-type-mono l-spaced-caps" style={{ color: 'var(--lithic-gold-ink)' }}>
                  {featuredRun ? t('On screen') : t('Up next')}
                </span>
                <h1 className={['l-type-sentence', styles.sentenceTitle].join(' ')}>{featured.title}</h1>
                <div className={styles.metaRow}>
                  <StoreIcon store={featured.store} size={15} />
                  <span className="l-type-mono l-spaced-caps">{featured.store}</span>
                  {featured.developer ? <span className="l-type-body">· {featured.developer}</span> : null}
                  {featured.install_size ? <span className="l-type-mono">· {featured.install_size}</span> : null}
                  {featured.last_played ? (
                    <span className="l-type-caption">· {`${t('Played')} ${day(featured.last_played)}`}</span>
                  ) : null}
                </div>

                {featuredInstall && featuredInstall.state !== 'failed' ? (
                  <BladeProgress value={featuredInstall.percent} tone="becoming" />
                ) : null}

                <div className={styles.actionsRow}>
                  {featured.installed ? (
                    <Plaque
                      kind="gold"
                      icon={featuredRun ? 'stop' : 'play_arrow'}
                      busy={launchingKeys.has(featuredKey)}
                      onClick={() => void playOrStop(featured)}
                    >
                      {featuredRun ? t('Stop') : t('Play')}
                    </Plaque>
                  ) : (
                    <Plaque
                      kind="gold"
                      icon="download"
                      onClick={() => navigate({ page: 'game', store: featured.store, id: featured.id })}
                    >
                      {t('Install')}
                    </Plaque>
                  )}
                  <Plaque
                    kind="line"
                    href={href({ page: 'game', store: featured.store, id: featured.id })}
                  >
                    {t('Open sheet')}
                  </Plaque>
                </div>
              </div>
            </div>
          </Slab>

          <div className={styles.sideStack}>
            <Slab
              tone={needsAttention ? 'attention' : 'alive'}
              title={needsAttention ? t('Needs you') : t('System quiet')}
              actions={
                <Claim tone={needsAttention ? 'attention' : 'alive'}>
                  {needsAttention ? t('Attention') : t('Clear')}
                </Claim>
              }
            >
              <RowList ariaLabel={t('Status highlights')}>
                {updatesCount > 0 ? (
                  <Tablet
                    compact
                    tone="attention"
                    title={t('Updates waiting')}
                    subtitle={`${updatesCount} ${updatesCount === 1 ? t('game') : t('games')}`}
                    onClick={() => navigate({ page: 'library' })}
                  />
                ) : null}
                {failedInstalls.length > 0 ? (
                  <Tablet
                    compact
                    tone="failed"
                    title={t('Install stopped with errors')}
                    subtitle={`${failedInstalls.length} ${t('in Activity')}`}
                    onClick={() => navigate({ page: 'downloads' })}
                  />
                ) : null}
                {signedInCount === 0 ? (
                  <Tablet
                    compact
                    tone="attention"
                    title={t('No store accounts linked')}
                    subtitle={t('Link Epic, GOG or Amazon to sync your catalogue')}
                    onClick={() => navigate({ page: 'accounts' })}
                  />
                ) : null}
                <Tablet
                  compact
                  tone={runningList.length + activeInstalls.length > 0 ? 'becoming' : 'idle'}
                  title={
                    runningList.length + activeInstalls.length > 0
                      ? t('Live sessions and transfers')
                      : t('No active transfers')
                  }
                  subtitle={`${runningList.length} ${t('running')} · ${activeInstalls.length} ${t('installing')}`}
                  onClick={() => navigate({ page: 'downloads' })}
                />
              </RowList>
            </Slab>
          </div>
        </div>
      ) : (
        <Empty
          icon="sports_esports"
          title={t('Nothing on the desk yet')}
          body={t('Link a store in Accounts or add a local executable to start building your library.')}
          action={
            <div style={{ display: 'flex', gap: 'var(--lithic-space-s2)' }}>
              <Plaque kind="gold" onClick={() => navigate({ page: 'accounts' })}>
                {t('Open Accounts')}
              </Plaque>
              <Plaque kind="line" onClick={() => setAddOpen(true)}>
                {t('Add local game')}
              </Plaque>
            </div>
          }
        />
      )}

      {games.length > 0 ? (
        <div className={styles.twoCol}>
          <Section
            index="01"
            kicker={t('Ready shelf')}
            title={t('Quick launch')}
            actions={
              <Plaque kind="quiet" size="small" endIcon="arrow_forward" href={href({ page: 'library' })}>
                {t('All installed')}
              </Plaque>
            }
          >
            {quickShelf.length > 0 ? (
              <RowList ariaLabel={t('Quick launch titles')}>
                {quickShelf.map((game) => {
                  const k = gameKey(game.store, game.id)
                  const isRunning = Boolean(running[k])
                  return (
                    <Tablet
                      key={k}
                      title={game.title}
                      subtitle={[game.store.toUpperCase(), game.install_size, game.last_played ? day(game.last_played) : '']
                        .filter(Boolean)
                        .join(' · ')}
                      mark={<GameArt game={game} variant="thumb" width={96} />}
                      href={href({ page: 'game', store: game.store, id: game.id })}
                      trailing={
                        <Plaque
                          kind={isRunning ? 'on' : 'tonal'}
                          size="small"
                          tone={isRunning ? 'alive' : undefined}
                          icon={isRunning ? 'stop' : 'play_arrow'}
                          busy={launchingKeys.has(k)}
                          onClick={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            void playOrStop(game)
                          }}
                        >
                          {isRunning ? t('Stop') : t('Play')}
                        </Plaque>
                      }
                    />
                  )
                })}
              </RowList>
            ) : (
              <Slab>
                <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
                  {t('Browse the catalogue in Store to install your first game.')}
                </p>
              </Slab>
            )}
          </Section>

          <Section index="02" kicker={t('Index')} title={t('Library breakdown')}>
            <Slab
              title={t('Titles by store')}
              actions={
                engineStats.total > 0 ? (
                  <Claim tone={engineStats.ready === engineStats.total ? 'alive' : 'attention'} mono>
                    {`${engineStats.ready}/${engineStats.total} ${t('engines')}`}
                  </Claim>
                ) : undefined
              }
            >
              {storeBreakdown.length > 0 ? (
                <EngravedChart data={storeBreakdown} ariaLabel={t('Titles by store')} />
              ) : null}
              <BladeMeter
                segments={[
                  {
                    key: 'installed',
                    label: t('Installed'),
                    value: installedCount,
                    tone: 'alive',
                  },
                  {
                    key: 'available',
                    label: t('Not installed'),
                    value: Math.max(0, games.length - installedCount),
                    tone: 'idle',
                  },
                ]}
                total={games.length}
              />
            </Slab>
          </Section>
        </div>
      ) : null}

      <AddGameDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </SheetPage>
  )
}
