import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  cancelInstall,
  dryRun,
  installWine,
  launchWith,
  removeLocal,
  repairGame,
  saveGameSettings,
  setFavorite,
  stopGame,
  syncSaves,
  updateGame,
  wineReleases,
  wineVersions,
  type LaunchPlan,
} from '../daemon/api'
import { rpc } from '../daemon/link'
import { gameKey, useDaemon } from '../daemon/store'
import type { GameSettings, LaunchOption, WineVersion } from '../daemon/types'
import { pickFile, pickFolder } from '../host/bridge'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { day, formatBytes } from '../lib/format'
import { href, navigate } from '../router'
import type { MineralTone } from '../theme/palette'
import { PAGE_SPECS } from '../theme/registry'
import { GameArt } from '../components/GameArt'
import { InstallPanel } from '../components/InstallPanel'
import { OptiPanel } from '../components/OptiPanel'
import { StoreIcon } from '../components/StoreIcon'
import { BladeProgress } from '../components/lithic/Blade'
import { Claim } from '../components/lithic/Claim'
import { requestConfirm } from '../components/lithic/confirmStore'
import { Empty } from '../components/lithic/Empty'
import { Facts } from '../components/lithic/Facts'
import { pushNotice } from '../components/lithic/notices'
import { Picker } from '../components/lithic/Picker'
import { Plaque } from '../components/lithic/Plaque'
import { Section } from '../components/lithic/Section'
import { SettingRow } from '../components/lithic/SettingRow'
import { Slab } from '../components/lithic/Slab'
import { Tabs } from '../components/lithic/Tabs'
import { PathField, TextField } from '../components/lithic/TextField'
import { Toggle } from '../components/lithic/Toggle'
import { SheetPage } from '../components/sheet/SheetPage'
import { useGameDetail } from './game/useGameDetail'
import styles from './GameDetail.module.css'

export interface GameDetailProps {
  store: string
  id: string
}

type DetailTab = 'overview' | 'settings' | 'logs'

function shellQuote(arg: string): string {
  if (arg === '') return "''"
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(arg)) return arg
  return `'${arg.replace(/'/g, "'\\''")}'`
}

export function GameDetail({ store, id }: GameDetailProps) {
  const t = useT()
  const key = useMemo(() => ({ store, id }), [store, id])
  const k = gameKey(store, id)

  const detail = useGameDetail(key)
  const installs = useDaemon((s) => s.installs)
  const running = useDaemon((s) => s.running)
  const installProgress = installs[k]
  const runState = running[k]

  const [tab, setTab] = useState<DetailTab>('overview')
  const [busyActions, setBusyActions] = useState<Set<string>>(() => new Set())
  const [pickedOptionName, setPickedOptionName] = useState('')
  const [wineList, setWineList] = useState<WineVersion[]>([])
  const [plan, setPlan] = useState<LaunchPlan | null>(null)
  const [planError, setPlanError] = useState('')

  const setActionBusy = (name: string, busy: boolean) => {
    setBusyActions((prev) => {
      const next = new Set(prev)
      if (busy) next.add(name)
      else next.delete(name)
      return next
    })
  }

  // Editable text fields inside Settings tab
  const [exeInput, setExeInput] = useState('')
  const [prefixInput, setPrefixInput] = useState('')
  const [savesInput, setSavesInput] = useState('')
  const [argsInput, setArgsInput] = useState('')

  const tabsId = useId()
  const gameRef = useRef(detail.game)
  gameRef.current = detail.game
  const settingsRef = useRef<GameSettings | null>(null)
  const prevSettingsRef = useRef<GameSettings | null>(null)
  const fieldRevRef = useRef<Record<string, number>>({})
  const dryRunSeqRef = useRef(0)
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    prevSettingsRef.current = null
    fieldRevRef.current = {}
  }, [k])

  useEffect(() => {
    const next = detail.settings
    settingsRef.current = next
    const prev = prevSettingsRef.current
    prevSettingsRef.current = next
    if (!next) {
      setExeInput('')
      setPrefixInput('')
      setSavesInput('')
      setArgsInput('')
      return
    }
    setExeInput((curr) => (!prev || curr === (prev.target_exe ?? '') ? (next.target_exe ?? '') : curr))
    setPrefixInput((curr) => (!prev || curr === (prev.wine_prefix ?? '') ? (next.wine_prefix ?? '') : curr))
    setSavesInput((curr) => (!prev || curr === (prev.saves_path ?? '') ? (next.saves_path ?? '') : curr))
    setArgsInput((curr) => (!prev || curr === (prev.launcher_args ?? '') ? (next.launcher_args ?? '') : curr))
  }, [detail.settings])

  const loadWineList = useCallback(() => {
    void wineVersions()
      .then((res) => setWineList(res.versions ?? []))
      .catch(() => setWineList([]))
  }, [])

  useEffect(() => {
    if (tab !== 'settings') return
    loadWineList()
  }, [tab, loadWineList])

  useEffect(() => {
    if (tab !== 'settings') return
    return rpc.on('wine.progress', (params) => {
      const event = params as { phase?: string; done?: boolean; error?: string; name?: string }
      if (!event.done) return
      if (event.error || event.phase === 'error') {
        pushNotice({
          tone: 'failed',
          title: t('Download failed'),
          detail: event.error || event.name,
        })
        return
      }
      pushNotice({
        tone: 'alive',
        title: event.name ? `${t('Installed')} ${event.name}` : t('Proton installed'),
      })
      loadWineList()
    })
  }, [tab, loadWineList, t])

  useEffect(() => {
    if (tab !== 'logs' || !detail.game?.installed) return
    const seq = ++dryRunSeqRef.current
    setPlan(null)
    setPlanError('')
    void detail.reloadLog()
    void dryRun(key)
      .then((res) => {
        if (seq !== dryRunSeqRef.current) return
        setPlan(res.plan ?? null)
        setPlanError(res.plan?.error ?? '')
      })
      .catch((err) => {
        if (seq !== dryRunSeqRef.current) return
        setPlan(null)
        setPlanError(errorMessage(err))
      })
    return () => {
      dryRunSeqRef.current += 1
    }
  }, [tab, key, detail])

  const game = detail.game
  const settings = detail.settings
  const isProton = (settings?.wine_version?.type ?? '') === 'proton'
  const isPlainWine = !isProton

  const tone: MineralTone = runState
    ? 'alive'
    : installProgress?.state === 'failed' || detail.crashed
      ? 'failed'
      : installProgress
        ? 'becoming'
        : game?.update_available
          ? 'attention'
          : game?.installed
            ? 'alive'
            : 'idle'

  const enqueueSettingsPatch = (
    patch: Partial<GameSettings>,
    description?: string,
    recordUndo = true,
    expectedRevs?: Record<string, number>,
  ): Promise<void> => {
    const task = writeQueueRef.current.then(async () => {
      const current = settingsRef.current
      if (!current) return
      const effectivePatch: Partial<GameSettings> = {}
      const effRecord = effectivePatch as Record<string, unknown>
      const patchRecord = patch as Record<string, unknown>
      for (const field of Object.keys(patch)) {
        if (expectedRevs && (fieldRevRef.current[field] ?? 0) !== expectedRevs[field]) {
          continue
        }
        effRecord[field] = patchRecord[field]
      }
      const fields = Object.keys(effectivePatch)
      if (fields.length === 0) return

      const inverse: Partial<GameSettings> = {}
      const invRecord = inverse as Record<string, unknown>
      const curRecord = current as unknown as Record<string, unknown>
      for (const field of fields) {
        invRecord[field] = curRecord[field]
      }
      const next: GameSettings = { ...current, ...effectivePatch }
      settingsRef.current = next
      detail.setSettings(next)
      try {
        await saveGameSettings(key, next)
        const capturedRevs: Record<string, number> = {}
        for (const field of fields) {
          const nextRev = (fieldRevRef.current[field] ?? 0) + 1
          fieldRevRef.current[field] = nextRev
          capturedRevs[field] = nextRev
        }
        if (recordUndo && description) {
          pushNotice({
            tone: 'alive',
            title: description,
            undo: () => enqueueSettingsPatch(inverse, description, false, capturedRevs),
          })
        }
      } catch (error) {
        const latest = settingsRef.current
        if (latest) {
          const rolledBack: GameSettings = { ...latest, ...inverse }
          settingsRef.current = rolledBack
          detail.setSettings(rolledBack)
        }
        pushNotice({
          tone: 'failed',
          title: description ?? t('Save failed'),
          detail: errorMessage(error),
        })
      }
    })
    writeQueueRef.current = task.catch(() => {})
    return task
  }

  const applySettingPatch = (patch: Partial<GameSettings>, description: string) =>
    enqueueSettingsPatch(patch, description, true)

  const toggleFav = async () => {
    if (!game) return
    const prevFav = Boolean(game.favorite)
    const nextFav = !prevFav
    detail.setGame({ ...game, favorite: nextFav })
    try {
      await setFavorite(key, nextFav)
      pushNotice({
        tone: 'alive',
        title: nextFav ? t('Added to favorites') : t('Removed from favorites'),
        detail: game.title,
        undo: async () => {
          await setFavorite(key, prevFav)
          const latest = gameRef.current
          if (latest) detail.setGame({ ...latest, favorite: prevFav })
        },
      })
    } catch (error) {
      const latest = gameRef.current
      if (latest) detail.setGame({ ...latest, favorite: prevFav })
      pushNotice({ tone: 'failed', title: game.title, detail: errorMessage(error) })
    }
  }

  const play = async (option?: LaunchOption) => {
    if (!game) return
    setActionBusy('play', true)
    try {
      await launchWith(key, option)
      pushNotice({ tone: 'alive', title: t('Launching'), detail: game.title })
    } catch (error) {
      pushNotice({ tone: 'failed', title: game.title, detail: errorMessage(error) })
    } finally {
      setActionBusy('play', false)
    }
  }

  const stop = async () => {
    if (!game) return
    setActionBusy('stop', true)
    try {
      await stopGame(key)
      pushNotice({ tone: 'idle', title: t('Stop requested'), detail: game.title })
    } catch (error) {
      pushNotice({ tone: 'failed', title: game.title, detail: errorMessage(error) })
    } finally {
      setActionBusy('stop', false)
    }
  }

  const triggerUpdate = async () => {
    if (!game) return
    setActionBusy('update', true)
    try {
      await updateGame(key)
      pushNotice({ tone: 'becoming', title: t('Update started'), detail: game.title })
    } catch (error) {
      pushNotice({ tone: 'failed', title: t('Update failed'), detail: errorMessage(error) })
    } finally {
      setActionBusy('update', false)
    }
  }

  const triggerRepair = async () => {
    if (!game) return
    setActionBusy('repair', true)
    try {
      await repairGame(key)
      pushNotice({ tone: 'becoming', title: t('Verifying installation'), detail: game.title })
    } catch (error) {
      pushNotice({ tone: 'failed', title: t('Verification failed'), detail: errorMessage(error) })
    } finally {
      setActionBusy('repair', false)
    }
  }

  const confirmRemoveLocal = async () => {
    if (!game) return
    const ok = await requestConfirm({
      title: t('Remove local title?'),
      body: t('Remove {title} from your Hikari library? Game files on disk are not deleted.', { title: game.title }),
      confirmLabel: t('Remove title'),
      danger: true,
    })
    if (!ok) return
    try {
      await removeLocal(game.id)
      pushNotice({ tone: 'idle', title: t('Removed from library'), detail: game.title })
      navigate({ page: 'library' })
    } catch (error) {
      pushNotice({ tone: 'failed', title: t('Could not remove title'), detail: errorMessage(error) })
    }
  }

  const selectedLaunchOption = detail.options.find((opt) => opt.name === pickedOptionName)

  const wineOptions = useMemo(
    () => [
      { value: '__system__', label: t('System Wine') },
      ...wineList.map((v) => ({
        value: v.bin,
        label: `${v.name} (${v.type || 'wine'})`,
      })),
    ],
    [wineList, t],
  )

  return (
    <SheetPage
      spec={PAGE_SPECS.game}
      place={game ? `${store.toUpperCase()} · ${game.title}` : PAGE_SPECS.game.place}
      leading={
        <Plaque kind="quiet" size="small" icon="arrow_back" href={href({ page: 'library' })}>
          {t('Library')}
        </Plaque>
      }
      badge={
        game ? (
          <Claim tone={tone}>
            {runState
              ? t('Running')
              : installProgress?.state === 'failed'
                ? t('Install failed')
                : installProgress
                  ? t('Installing')
                  : detail.crashed
                    ? t('Exited unexpectedly')
                    : game.update_available
                      ? t('Update ready')
                      : game.installed
                        ? t('Installed')
                        : t('Not installed')}
          </Claim>
        ) : undefined
      }
    >
      {!game ? (
        <Empty
          icon="sports_esports"
          title={t('Loading title details...')}
          body={t('Waiting for game information from the daemon.')}
          action={
            <Plaque kind="line" href={href({ page: 'library' })}>
              {t('Back to Library')}
            </Plaque>
          }
        />
      ) : (
        <>
          <Slab
            tone={tone === 'idle' ? undefined : tone}
            actions={
              <Plaque
                kind={game.favorite ? 'tonal' : 'quiet'}
                size="small"
                icon="star"
                onClick={() => void toggleFav()}
              >
                {game.favorite ? t('Favorited') : t('Favorite')}
              </Plaque>
            }
          >
            <div className={styles.heroSlab}>
              <div className={styles.coverCol}>
                <GameArt game={game} variant="cover" width={360} />
              </div>

              <div className={styles.infoCol}>
                <div className={styles.titleRow}>
                  <h1 className={['l-type-sentence', styles.title].join(' ')}>{game.title}</h1>
                </div>

                <div className={styles.meta}>
                  <StoreIcon store={game.store} size={15} />
                  <span className="l-type-mono l-spaced-caps">{game.store}</span>
                  {game.developer ? <span>· {game.developer}</span> : null}
                  {game.version ? <span className="l-type-mono">· {game.version}</span> : null}
                  {game.install_size ? <span className="l-type-mono">· {game.install_size}</span> : null}
                </div>

                {installProgress && installProgress.state !== 'failed' ? (
                  <div style={{ display: 'grid', gap: '6px' }}>
                    <BladeProgress value={installProgress.percent} tone="becoming" />
                    <span className="l-type-mono" style={{ color: 'var(--lithic-fg2)' }}>
                      {[
                        installProgress.state,
                        typeof installProgress.percent === 'number' ? `${Math.round(installProgress.percent)}%` : '',
                        installProgress.bytes,
                        installProgress.eta ? `${t('ETA')} ${installProgress.eta}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                ) : null}

                {detail.crashed ? (
                  <Slab compact tone="failed" title={t('Game exited unexpectedly')}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                      <span className="l-type-body">
                        {detail.log?.error || t('Check Command & Logs for process output.')}
                      </span>
                      <Plaque kind="line" size="small" onClick={() => setTab('logs')}>
                        {t('View logs')}
                      </Plaque>
                    </div>
                  </Slab>
                ) : null}

                <div className={styles.actions}>
                  {runState ? (
                    <Plaque kind="gold" icon="stop" busy={busyActions.has('stop')} onClick={() => void stop()}>
                      {t('Stop')}
                    </Plaque>
                  ) : installProgress && installProgress.state !== 'failed' ? (
                    <Plaque
                      kind="dangerLine"
                      icon="close"
                      onClick={() =>
                        void cancelInstall(key).catch((error) =>
                          pushNotice({ tone: 'failed', title: t('Cancel failed'), detail: errorMessage(error) }),
                        )
                      }
                    >
                      {t('Cancel install')}
                    </Plaque>
                  ) : game.installed ? (
                    <Plaque
                      kind="gold"
                      icon="play_arrow"
                      busy={busyActions.has('play')}
                      onClick={() => void play(selectedLaunchOption)}
                    >
                      {t('Play')}
                    </Plaque>
                  ) : (
                    <Plaque kind="gold" icon="download" onClick={() => setTab('overview')}>
                      {t('Prepare install')}
                    </Plaque>
                  )}

                  {game.update_available ? (
                    <Plaque
                      kind="tonal"
                      tone="attention"
                      icon="update"
                      busy={busyActions.has('update')}
                      onClick={() => void triggerUpdate()}
                    >
                      {t('Update')}
                    </Plaque>
                  ) : null}

                  {game.installed && game.store !== 'local' ? (
                    <Plaque
                      kind="line"
                      icon="build"
                      busy={busyActions.has('repair')}
                      onClick={() => void triggerRepair()}
                    >
                      {t('Verify & repair')}
                    </Plaque>
                  ) : null}

                  {game.store === 'local' ? (
                    <Plaque kind="dangerLine" icon="delete" onClick={() => void confirmRemoveLocal()}>
                      {t('Remove')}
                    </Plaque>
                  ) : null}
                </div>
              </div>
            </div>
          </Slab>

          <Tabs
            value={tab}
            onChange={setTab}
            idPrefix={tabsId}
            ariaLabel={t('Game sections')}
            items={[
              {
                id: 'overview',
                label: t('Overview'),
                icon: 'info',
                panelId: `${tabsId}-panel-overview`,
                tabId: `${tabsId}-tab-overview`,
              },
              {
                id: 'settings',
                label: t('Settings'),
                icon: 'tune',
                disabled: !game.installed,
                panelId: `${tabsId}-panel-settings`,
                tabId: `${tabsId}-tab-settings`,
              },
              {
                id: 'logs',
                label: t('Command & Logs'),
                icon: 'terminal',
                disabled: !game.installed,
                panelId: `${tabsId}-panel-logs`,
                tabId: `${tabsId}-tab-logs`,
              },
            ]}
          />

          <div
            key={tab}
            role="tabpanel"
            tabIndex={0}
            id={`${tabsId}-panel-${tab}`}
            aria-labelledby={`${tabsId}-tab-${tab}`}
            className="l-panel-enter"
          >
            {tab === 'overview' ? (
            <div className={styles.twoCol}>
              <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
                {!game.installed ? (
                  <InstallPanel
                    game={game}
                    info={detail.install}
                    progress={installProgress}
                    onStarted={() => {}}
                    onFailed={(msg) => pushNotice({ tone: 'failed', title: t('Install failed'), detail: msg })}
                  />
                ) : null}

                <Slab title={t('Specifications')}>
                  <Facts
                    items={[
                      { label: t('Store'), value: game.store.toUpperCase(), mono: true },
                      { label: t('Platform'), value: game.platform },
                      { label: t('Runner'), value: game.runner },
                      { label: t('Version'), value: game.version || detail.install?.version, mono: true },
                      { label: t('On disk'), value: game.install_size || formatBytes(detail.install?.disk_size), mono: true },
                      { label: t('Executable'), value: game.executable, mono: true, copyText: game.executable },
                      { label: t('Install folder'), value: game.install_path, mono: true, copyText: game.install_path },
                      { label: t('Last played'), value: game.last_played ? day(game.last_played) : undefined },
                      { label: t('Sessions'), value: typeof game.play_count === 'number' && game.play_count > 0 ? game.play_count : undefined, mono: true },
                      { label: t('Cloud saves'), value: game.cloud_saves ? t('Supported') : undefined },
                      { label: t('Offline mode'), value: game.can_run_offline ? t('Supported') : undefined },
                    ]}
                  />
                </Slab>
              </div>

              <OptiPanel
                gameKey_={key}
                status={detail.opti}
                installed={game.installed}
                hasPrimaryGold
                onNote={() => {}}
                onFailed={(msg) => pushNotice({ tone: 'failed', title: t('OptiScaler error'), detail: msg })}
                onChanged={detail.reloadOpti}
              />
            </div>
          ) : null}

          {tab === 'settings' ? (
            !settings ? (
              <Slab>
                <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
                  {t('Loading per-title settings...')}
                </p>
              </Slab>
            ) : (
              <div className={styles.settingsStack}>
                {detail.options.length > 0 ? (
                  <Section index="01" kicker={t('Launch')} title={t('Launch option')}>
                    <Slab>
                      <SettingRow
                        label={t('Active launch configuration')}
                        detail={t('Select which executable entry starts when you press Play.')}
                      >
                        <Picker
                          value={pickedOptionName || detail.options[0]?.name || ''}
                          options={detail.options.map((opt) => ({
                            value: opt.name,
                            label: opt.name,
                            detail: opt.exe,
                          }))}
                          onChange={setPickedOptionName}
                          ariaLabel={t('Launch option')}
                        />
                      </SettingRow>
                    </Slab>
                  </Section>
                ) : null}

                <Section index="02" kicker={t('Paths & Runtime')} title={t('Executable and compatibility')}>
                  <Slab>
                    <SettingRow
                      label={t('Compatibility layer')}
                      detail={t('Choose Wine or Proton build for this title.')}
                      changed={Boolean(settings.wine_version?.bin)}
                      onReset={() => void applySettingPatch({ wine_version: undefined }, t('Reset to system Wine'))}
                    >
                      <Picker
                        ariaLabel={t('Compatibility layer')}
                        value={settings.wine_version?.bin ?? '__system__'}
                        options={wineOptions}
                        onChange={(bin) => {
                          if (bin === '__system__') {
                            void applySettingPatch({ wine_version: undefined }, t('Using system Wine'))
                            return
                          }
                          const picked = wineList.find((w) => w.bin === bin)
                          if (!picked) return
                          void applySettingPatch(
                            {
                              wine_version: {
                                bin: picked.bin,
                                name: picked.name,
                                type: picked.type,
                                source: picked.source,
                              },
                            },
                            `${t('Runtime')}: ${picked.name}`,
                          )
                        }}
                      />
                      <Plaque
                        kind="quiet"
                        size="small"
                        icon="download"
                        onClick={() => {
                          void wineReleases()
                            .then(async (res) => {
                              const tag = res.releases?.[0]?.tag
                              if (!tag) {
                                pushNotice({ tone: 'idle', title: t('No Proton releases available') })
                                return
                              }
                              await installWine(tag)
                              pushNotice({ tone: 'becoming', title: `${t('Downloading')} ${tag}` })
                            })
                            .catch((err) =>
                              pushNotice({ tone: 'failed', title: t('Download failed'), detail: errorMessage(err) }),
                            )
                        }}
                      >
                        {t('Get latest Proton')}
                      </Plaque>
                    </SettingRow>

                    <SettingRow
                      label={t('Custom executable')}
                      detail={t('Override when the launcher needs a pre-loader or mod loader binary.')}
                      changed={Boolean(settings.target_exe)}
                      onReset={() => {
                        setExeInput('')
                        void applySettingPatch({ target_exe: '' }, t('Cleared custom executable'))
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <PathField
                          value={exeInput}
                          onChange={setExeInput}
                          onPick={async () => {
                            const picked = await pickFile(t('Choose game executable'))
                            if (picked) {
                              setExeInput(picked)
                              void applySettingPatch({ target_exe: picked }, t('Updated executable'))
                            }
                          }}
                          placeholder={game.executable || t("Default game executable")}
                        />
                        {exeInput !== settings.target_exe ? (
                          <Plaque
                            kind="tonal"
                            size="small"
                            onClick={() =>
                              void applySettingPatch({ target_exe: exeInput.trim() }, t('Updated executable'))
                            }
                          >
                            {t('Apply')}
                          </Plaque>
                        ) : null}
                      </div>
                    </SettingRow>

                    <SettingRow
                      label={t('Wine prefix')}
                      detail={t('Directory holding registry and Windows runtime files.')}
                      changed={Boolean(settings.wine_prefix)}
                      onReset={() => {
                        setPrefixInput('')
                        void applySettingPatch({ wine_prefix: '' }, t('Reset Wine prefix'))
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <PathField
                          value={prefixInput}
                          onChange={setPrefixInput}
                          onPick={async () => {
                            const picked = await pickFolder(t('Choose prefix folder'))
                            if (picked) {
                              setPrefixInput(picked)
                              void applySettingPatch({ wine_prefix: picked }, t('Updated Wine prefix'))
                            }
                          }}
                          placeholder={t('One prefix per game')}
                        />
                        {prefixInput !== settings.wine_prefix ? (
                          <Plaque
                            kind="tonal"
                            size="small"
                            onClick={() =>
                              void applySettingPatch({ wine_prefix: prefixInput.trim() }, t('Updated Wine prefix'))
                            }
                          >
                            {t('Apply')}
                          </Plaque>
                        ) : null}
                      </div>
                    </SettingRow>

                    <SettingRow
                      label={t('Launcher arguments')}
                      detail={t('Additional command-line flags passed to the game process.')}
                      changed={Boolean(settings.launcher_args)}
                      onReset={() => {
                        setArgsInput('')
                        void applySettingPatch({ launcher_args: '' }, t('Cleared launcher arguments'))
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <TextField
                          value={argsInput}
                          onChange={setArgsInput}
                          mono
                          placeholder="-fullscreen"
                        />
                        {argsInput !== settings.launcher_args ? (
                          <Plaque
                            kind="tonal"
                            size="small"
                            onClick={() =>
                              void applySettingPatch({ launcher_args: argsInput.trim() }, t('Updated arguments'))
                            }
                          >
                            {t('Apply')}
                          </Plaque>
                        ) : null}
                      </div>
                    </SettingRow>

                    <SettingRow
                      label={t('Save path')}
                      detail={t('Folder used when syncing cloud saves.')}
                      changed={Boolean(settings.saves_path)}
                      onReset={() => {
                        setSavesInput('')
                        void applySettingPatch({ saves_path: '' }, t('Cleared save path'))
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <PathField
                          value={savesInput}
                          onChange={setSavesInput}
                          onPick={async () => {
                            const picked = await pickFolder(t('Choose saves folder'))
                            if (picked) {
                              setSavesInput(picked)
                              void applySettingPatch({ saves_path: picked }, t('Updated save path'))
                            }
                          }}
                          placeholder={t('Save directory')}
                        />
                        {savesInput !== (settings.saves_path ?? '') ? (
                          <Plaque
                            kind="tonal"
                            size="small"
                            onClick={() =>
                              void applySettingPatch({ saves_path: savesInput.trim() }, t('Updated save path'))
                            }
                          >
                            {t('Apply')}
                          </Plaque>
                        ) : null}
                        {game.store === 'epic' ? (
                          <>
                            <Plaque
                              kind="line"
                              size="small"
                              onClick={() =>
                                void syncSaves(key, 'download')
                                  .then(() => pushNotice({ tone: 'alive', title: t('Saves downloaded') }))
                                  .catch((err) =>
                                    pushNotice({ tone: 'failed', title: t('Sync failed'), detail: errorMessage(err) }),
                                  )
                              }
                            >
                              {t('Download saves')}
                            </Plaque>
                            <Plaque
                              kind="line"
                              size="small"
                              onClick={() =>
                                void syncSaves(key, 'upload')
                                  .then(() => pushNotice({ tone: 'alive', title: t('Saves uploaded') }))
                                  .catch((err) =>
                                    pushNotice({ tone: 'failed', title: t('Sync failed'), detail: errorMessage(err) }),
                                  )
                              }
                            >
                              {t('Upload saves')}
                            </Plaque>
                          </>
                        ) : null}
                      </div>
                    </SettingRow>
                  </Slab>
                </Section>

                <Section index="03" kicker={t('Runtime options')} title={t('Launch switches')}>
                  <Slab>
                    <SettingRow label={t('MangoHud')} detail={t('FPS and frame-time overlay.')} changed={settings.show_mangohud}>
                      <Toggle
                        label={t('MangoHud')}
                        checked={settings.show_mangohud}
                        onChange={(v) => void applySettingPatch({ show_mangohud: v }, t('MangoHud'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('GameMode')} detail={t('CPU governor and scheduling for the game process.')} changed={settings.use_gamemode}>
                      <Toggle
                        label={t('GameMode')}
                        checked={settings.use_gamemode}
                        onChange={(v) => void applySettingPatch({ use_gamemode: v }, t('GameMode'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('FSR (Proton)')} detail={t('Full-screen FSR scaling inside Proton.')} changed={settings.enable_fsr}>
                      <Toggle
                        label={t('FSR (Proton)')}
                        disabled={!isProton}
                        checked={settings.enable_fsr}
                        onChange={(v) => void applySettingPatch({ enable_fsr: v }, t('FSR'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('Offline mode')} detail={t('Launch without store checks when allowed.')} changed={settings.offline_mode}>
                      <Toggle
                        label={t('Offline mode')}
                        checked={settings.offline_mode}
                        onChange={(v) => void applySettingPatch({ offline_mode: v }, t('Offline mode'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('Disable umu')} detail={t('Run the Proton build directly instead of umu-run.')} changed={settings.disable_umu}>
                      <Toggle
                        label={t('Disable umu')}
                        checked={settings.disable_umu}
                        onChange={(v) => void applySettingPatch({ disable_umu: v }, t('Disable umu'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('DXVK')} detail={isPlainWine ? t('Install DXVK in plain Wine prefix.') : t('Plain Wine only.')} changed={settings.auto_install_dxvk}>
                      <Toggle
                        label={t('DXVK')}
                        disabled={!isPlainWine}
                        checked={settings.auto_install_dxvk}
                        onChange={(v) => void applySettingPatch({ auto_install_dxvk: v }, t('DXVK'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('VKD3D-Proton')} detail={isPlainWine ? t('Direct3D 12 translation for plain Wine.') : t('Plain Wine only.')} changed={settings.auto_install_vkd3d}>
                      <Toggle
                        label={t('VKD3D-Proton')}
                        disabled={!isPlainWine}
                        checked={settings.auto_install_vkd3d}
                        onChange={(v) => void applySettingPatch({ auto_install_vkd3d: v }, t('VKD3D-Proton'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('DXVK-NVAPI')} detail={isPlainWine ? t('DLSS hooks for plain Wine.') : t('Plain Wine only.')} changed={settings.auto_install_dxvk_nvapi}>
                      <Toggle
                        label={t('DXVK-NVAPI')}
                        disabled={!isPlainWine}
                        checked={settings.auto_install_dxvk_nvapi}
                        onChange={(v) => void applySettingPatch({ auto_install_dxvk_nvapi: v }, t('DXVK-NVAPI'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('EAC runtime')} detail={isProton ? t('Easy Anti-Cheat runtime for Proton.') : t('Proton only.')} changed={settings.eac_runtime}>
                      <Toggle
                        label={t('EAC runtime')}
                        disabled={!isProton}
                        checked={settings.eac_runtime}
                        onChange={(v) => void applySettingPatch({ eac_runtime: v }, t('EAC runtime'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('BattlEye runtime')} detail={isProton ? t('BattlEye runtime for Proton.') : t('Proton only.')} changed={settings.battleye_runtime}>
                      <Toggle
                        label={t('BattlEye runtime')}
                        disabled={!isProton}
                        checked={settings.battleye_runtime}
                        onChange={(v) => void applySettingPatch({ battleye_runtime: v }, t('BattlEye runtime'))}
                      />
                    </SettingRow>
                    <SettingRow label={t('Epic EOS overlay')} detail={game.store === 'epic' ? t('Hooks the game; off by default.') : t('Epic titles only.')} changed={settings.enable_eos_overlay}>
                      <Toggle
                        label={t('Epic EOS overlay')}
                        disabled={game.store !== 'epic'}
                        checked={settings.enable_eos_overlay}
                        onChange={(v) => void applySettingPatch({ enable_eos_overlay: v }, t('Epic EOS overlay'))}
                      />
                    </SettingRow>
                  </Slab>
                </Section>
              </div>
            )
          ) : null}

          {tab === 'logs' ? (
            <div className={styles.twoCol}>
              <Slab
                title={t('Dry-run launch command')}
                subtitle={t('Exact argv and environment Hikari builds without starting the process.')}
                actions={
                  plan?.argv?.length ? (
                    <Plaque
                      kind="quiet"
                      size="small"
                      icon="content_copy"
                      onClick={() => {
                        const cmd = plan.argv?.map(shellQuote).join(' ') ?? ''
                        const writeText = navigator.clipboard?.writeText?.bind(navigator.clipboard)
                        if (!writeText) {
                          pushNotice({
                            tone: 'failed',
                            title: t('Copy failed'),
                            detail: t('Clipboard access is unavailable; copy the command from the log view below.'),
                          })
                          return
                        }
                        void writeText(cmd)
                          .then(() => pushNotice({ tone: 'alive', title: t('Command copied') }))
                          .catch((error) =>
                            pushNotice({
                              tone: 'failed',
                              title: t('Copy failed'),
                              detail: errorMessage(error),
                            }),
                          )
                      }}
                    >
                      {t('Copy')}
                    </Plaque>
                  ) : undefined
                }
              >
                {planError ? (
                  <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-jasper)' }}>
                    {planError}
                  </p>
                ) : null}
                <pre className={['l-cut l-scroll l-type-mono', styles.logPre].join(' ')}>
                  {plan?.argv?.length
                    ? [
                        JSON.stringify(plan.argv),
                        '',
                        ...Object.entries(plan.env ?? {}).map(([ek, ev]) => `${ek}=${ev}`),
                      ].join('\n')
                    : t('No dry-run output available.')}
                </pre>
              </Slab>

              <Slab
                title={t('Last run output')}
                subtitle={
                  detail.log
                    ? `${detail.log.running ? t('Running') : `${t('Exit')} ${detail.log.exit_code}`}${detail.log.mod_stop ? ` · ${detail.log.mod_stop}` : ''}`
                    : t('Recent stdout and stderr captured during launch.')
                }
                actions={
                  <Plaque kind="quiet" size="small" icon="refresh" onClick={() => void detail.reloadLog()}>
                    {t('Refresh')}
                  </Plaque>
                }
              >
                <pre className={['l-cut l-scroll l-type-mono', styles.logPre].join(' ')}>
                  {detail.log?.lines?.length ? detail.log.lines.join('\n') : t('No run output recorded yet.')}
                </pre>
              </Slab>
            </div>
          ) : null}
          </div>
        </>
      )}
    </SheetPage>
  )
}
