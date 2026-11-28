import { useEffect, useMemo, useState } from 'react'
import { launchWith, refreshAll, stopGame } from '../daemon/api'
import { refreshLibrary } from '../daemon/link'
import { gameKey, useDaemon } from '../daemon/store'
import type { Game } from '../daemon/types'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { day } from '../lib/format'
import { href, navigate } from '../router'
import { PAGE_SPECS } from '../theme/registry'
import { GameArt } from '../components/GameArt'
import { GameGrid } from '../components/GameGrid'
import { toneForGame } from '../components/GameTile'
import { StoreIcon } from '../components/StoreIcon'
import { Claim } from '../components/lithic/Claim'
import { Empty } from '../components/lithic/Empty'
import { Facts } from '../components/lithic/Facts'
import { Filters } from '../components/lithic/Filters'
import { pushNotice } from '../components/lithic/notices'
import { Picker } from '../components/lithic/Picker'
import { Plaque } from '../components/lithic/Plaque'
import { Segmented } from '../components/lithic/Segmented'
import { Slab } from '../components/lithic/Slab'
import { RowList, Tablet } from '../components/lithic/Tablet'
import { SearchField } from '../components/lithic/TextField'
import { SheetPage } from '../components/sheet/SheetPage'
import { AddGameDialog } from './AddGameDialog'
import styles from './Library.module.css'

export interface LibraryProps {
  mode: 'library' | 'store'
}

type SortKey = 'title' | 'recent' | 'store'
type ViewMode = 'grid' | 'list'
type ScopeFilter = 'all' | 'installed' | 'favorites' | 'updates' | 'epic' | 'gog' | 'amazon' | 'steam' | 'local'

export function Library({ mode }: LibraryProps) {
  const t = useT()
  const games = useDaemon((s) => s.games)
  const installs = useDaemon((s) => s.installs)
  const running = useDaemon((s) => s.running)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ScopeFilter>(mode === 'library' ? 'installed' : 'all')
  const [explicitFilter, setExplicitFilter] = useState(false)
  const [sort, setSort] = useState<SortKey>('title')
  const [view, setView] = useState<ViewMode>('grid')
  const [selectedKey, setSelectedKey] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [addOpen, setAddOpen] = useState(false)

  useEffect(() => {
    setFilter(mode === 'library' ? 'installed' : 'all')
    setExplicitFilter(false)
    setQuery('')
  }, [mode])

  const counts = useMemo(() => {
    const map: Record<ScopeFilter, number> = {
      all: games.length,
      installed: 0,
      favorites: 0,
      updates: 0,
      epic: 0,
      gog: 0,
      amazon: 0,
      steam: 0,
      local: 0,
    }
    for (const g of games) {
      if (g.installed) map.installed += 1
      if (g.favorite) map.favorites += 1
      if (g.update_available) map.updates += 1
      const st = g.store.toLowerCase()
      if (st === 'epic' || st === 'gog' || st === 'amazon' || st === 'steam' || st === 'local') {
        map[st] += 1
      }
    }
    return map
  }, [games])

  // If Library has zero installed games initially, show 'all' cleanly until user explicitly selects a filter.
  const effectiveFilter =
    mode === 'library' && !explicitFilter && filter === 'installed' && counts.installed === 0 ? 'all' : filter

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = games.filter((g) => {
      if (q && !g.title.toLowerCase().includes(q) && !(g.developer ?? '').toLowerCase().includes(q)) {
        return false
      }
      switch (effectiveFilter) {
        case 'installed':
          return g.installed
        case 'favorites':
          return Boolean(g.favorite)
        case 'updates':
          return Boolean(g.update_available)
        case 'epic':
        case 'gog':
        case 'amazon':
        case 'steam':
        case 'local':
          return g.store.toLowerCase() === effectiveFilter
        default:
          return true
      }
    })

    return [...list].sort((a, b) => {
      if (sort === 'recent') {
        const cmp = (b.last_played ?? '').localeCompare(a.last_played ?? '')
        if (cmp !== 0) return cmp
      } else if (sort === 'store') {
        const cmp = a.store.localeCompare(b.store)
        if (cmp !== 0) return cmp
      }
      return a.title.localeCompare(b.title)
    })
  }, [games, query, effectiveFilter, sort])

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedKey('')
      return
    }
    const stillHere = filtered.some((g) => gameKey(g.store, g.id) === selectedKey)
    if (!stillHere) {
      const first = filtered[0]!
      setSelectedKey(gameKey(first.store, first.id))
    }
  }, [filtered, selectedKey])

  const selectedGame = useMemo<Game | null>(
    () => filtered.find((g) => gameKey(g.store, g.id) === selectedKey) ?? filtered[0] ?? null,
    [filtered, selectedKey],
  )

  const sync = async () => {
    setRefreshing(true)
    let refreshErr: unknown = null
    try {
      await refreshAll().catch((err) => {
        refreshErr = err
      })
      await refreshLibrary()
      if (refreshErr) {
        pushNotice({ tone: 'failed', title: t('Refresh failed'), detail: errorMessage(refreshErr) })
      }
    } catch (error) {
      pushNotice({ tone: 'failed', title: t('Refresh failed'), detail: errorMessage(refreshErr ?? error) })
    } finally {
      setRefreshing(false)
    }
  }

  const filterItems = useMemo(() => {
    const base: { value: ScopeFilter; label: string; count: number }[] = [
      { value: 'all', label: t('All'), count: counts.all },
      { value: 'installed', label: t('Installed'), count: counts.installed },
    ]
    if (counts.favorites > 0 || effectiveFilter === 'favorites') {
      base.push({ value: 'favorites', label: t('Favorites'), count: counts.favorites })
    }
    if (counts.updates > 0 || effectiveFilter === 'updates') {
      base.push({ value: 'updates', label: t('Updates'), count: counts.updates })
    }
    for (const store of ['epic', 'gog', 'amazon', 'steam', 'local'] as const) {
      if (counts[store] > 0) {
        base.push({ value: store, label: store.toUpperCase(), count: counts[store] })
      }
    }
    return base
  }, [counts, t])

  const spec = mode === 'store' ? PAGE_SPECS.store : PAGE_SPECS.library
  const selKey = selectedGame ? gameKey(selectedGame.store, selectedGame.id) : ''
  const selRunning = selKey ? running[selKey] : undefined
  const selInstall = selKey ? installs[selKey] : undefined

  return (
    <SheetPage
      spec={spec}
      badge={
        <Claim tone="idle" mono>
          {`${filtered.length} / ${games.length}`}
        </Claim>
      }
      actions={
        <>
          <Plaque kind="quiet" size="small" icon="refresh" busy={refreshing} onClick={() => void sync()}>
            {t('Refresh')}
          </Plaque>
          <Plaque kind="line" size="small" icon="add" onClick={() => setAddOpen(true)}>
            {t('Add game')}
          </Plaque>
        </>
      }
    >
      <div className={styles.toolbar}>
        <SearchField value={query} onChange={setQuery} placeholder={t('Filter titles or studios...')} />
        <div className={styles.controls}>
          <Picker
            ariaLabel={t('Sort order')}
            value={sort}
            options={[
              { value: 'title', label: t('Sort: Name') },
              { value: 'recent', label: t('Sort: Recently played') },
              { value: 'store', label: t('Sort: Store') },
            ]}
            onChange={setSort}
          />
          <Segmented
            ariaLabel={t('Layout mode')}
            value={view}
            options={[
              { value: 'grid', label: t('Grid'), icon: 'grid_view' },
              { value: 'list', label: t('List'), icon: 'view_list' },
            ]}
            onChange={setView}
          />
        </div>
      </div>

      <Filters
        value={effectiveFilter}
        items={filterItems}
        onChange={(next) => {
          setExplicitFilter(true)
          setFilter(next)
        }}
        ariaLabel={t('Library filters')}
      />

      {filtered.length === 0 ? (
        <Empty
          icon={query ? 'search' : 'sports_esports'}
          title={
            query
              ? t('No matching titles')
              : effectiveFilter === 'favorites'
                ? t('No favorite titles yet')
                : effectiveFilter === 'updates'
                  ? t('No updates available')
                  : effectiveFilter !== 'all' && effectiveFilter !== 'installed'
                    ? t('No matching titles')
                    : mode === 'library'
                      ? t('No installed titles yet')
                      : t('Catalogue empty')
          }
          body={
            query
              ? t('Try another word or clear the current filter.')
              : effectiveFilter !== 'all' && (mode !== 'library' || effectiveFilter !== 'installed')
                ? t('Nothing matches the active filter.')
                : mode === 'library'
                  ? t('Install titles from Store, or add a local executable.')
                  : t('Sign in to a store in Accounts or refresh the catalogue.')
          }
          action={
            query || effectiveFilter !== 'all' ? (
              <Plaque
                kind="line"
                onClick={() => {
                  setQuery('')
                  setExplicitFilter(true)
                  setFilter('all')
                }}
              >
                {t('Show all titles')}
              </Plaque>
            ) : (
              <Plaque kind="gold" onClick={() => navigate({ page: 'accounts' })}>
                {t('Open Accounts')}
              </Plaque>
            )
          }
        />
      ) : view === 'grid' ? (
        <GameGrid games={filtered} />
      ) : (
        <div className={styles.split}>
          <RowList ariaLabel={t('Games list')}>
            {filtered.map((game) => {
              const k = gameKey(game.store, game.id)
              const inst = installs[k]
              const run = running[k]
              return (
                <Tablet
                  key={k}
                  title={game.title}
                  subtitle={[game.store.toUpperCase(), game.install_size, game.installed ? t('Installed') : t('Available')]
                    .filter(Boolean)
                    .join(' · ')}
                  mark={<GameArt game={game} variant="thumb" width={96} />}
                  tone={toneForGame(game, inst, run)}
                  progress={inst?.state === 'failed' ? undefined : inst?.percent}
                  selected={k === selKey}
                  onClick={() => setSelectedKey(k)}
                  trailing={
                    <Plaque kind={k === selKey ? 'on' : 'quiet'} size="small" href={href({ page: 'game', store: game.store, id: game.id })}>
                      {t('Open')}
                    </Plaque>
                  }
                />
              )
            })}
          </RowList>

          {selectedGame ? (
            <div key={selKey} className={['l-panel-enter', styles.inspector].join(' ')}>
              <Slab
                tone={selRunning ? 'alive' : selInstall ? 'becoming' : selectedGame.update_available ? 'attention' : undefined}
                actions={
                  <Claim tone={selectedGame.installed ? 'alive' : 'idle'}>
                    {selectedGame.installed ? t('Installed') : t('Not installed')}
                  </Claim>
                }
              >
                <div className={styles.inspectorHead}>
                  <GameArt game={selectedGame} variant="cover" width={240} />
                  <div style={{ display: 'grid', gap: 'var(--lithic-space-s2)', minWidth: 0 }}>
                    <h2 className="l-type-section" style={{ margin: 0 }}>
                      {selectedGame.title}
                    </h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--lithic-fg2)' }}>
                      <StoreIcon store={selectedGame.store} size={14} />
                      <span className="l-type-mono l-spaced-caps">{selectedGame.store}</span>
                    </div>
                    {selectedGame.developer ? (
                      <span className="l-type-body" style={{ color: 'var(--lithic-fg2)' }}>
                        {selectedGame.developer}
                      </span>
                    ) : null}
                  </div>
                </div>

                <Facts
                  items={[
                    { label: t('Platform'), value: selectedGame.platform },
                    { label: t('Runner'), value: selectedGame.runner },
                    { label: t('Version'), value: selectedGame.version, mono: true },
                    { label: t('Size on disk'), value: selectedGame.install_size, mono: true },
                    { label: t('Last played'), value: selectedGame.last_played ? day(selectedGame.last_played) : undefined },
                    { label: t('Folder'), value: selectedGame.install_path, mono: true },
                  ]}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
                  {selectedGame.installed ? (
                    <Plaque
                      kind="gold"
                      icon={selRunning ? 'stop' : 'play_arrow'}
                      onClick={() => {
                        const call = selRunning
                          ? stopGame({ store: selectedGame.store, id: selectedGame.id })
                          : launchWith({ store: selectedGame.store, id: selectedGame.id })
                        void call.catch((err) =>
                          pushNotice({ tone: 'failed', title: selectedGame.title, detail: errorMessage(err) }),
                        )
                      }}
                    >
                      {selRunning ? t('Stop') : t('Play')}
                    </Plaque>
                  ) : null}
                  <Plaque
                    kind={selectedGame.installed ? 'line' : 'gold'}
                    href={href({ page: 'game', store: selectedGame.store, id: selectedGame.id })}
                  >
                    {t('Open game page')}
                  </Plaque>
                </div>
              </Slab>
            </div>
          ) : null}
        </div>
      )}

      <AddGameDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </SheetPage>
  )
}
