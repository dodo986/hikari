import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  modsDeploy,
  modsInstallArchive,
  modsInstalled,
  modsLogout,
  modsRestore,
  modsUpdate,
  modsUpdates,
} from '../../daemon/mods'
import { refreshMods } from '../../daemon/modsLink'
import { useDaemon } from '../../daemon/store'
import type { ModsGame, ModsInstalled, ModUpdate, ModsUpdates } from '../../daemon/types'
import { pickFile } from '../../host/bridge'
import { useT } from '../../i18n/t'
import { errorMessage } from '../../lib/errors'
import { JobPanel } from '../../components/JobPanel'
import { Claim } from '../../components/lithic/Claim'
import { pushNotice } from '../../components/lithic/notices'
import { Plaque } from '../../components/lithic/Plaque'
import { Slab } from '../../components/lithic/Slab'
import { Tabs } from '../../components/lithic/Tabs'
import { RowList, Tablet } from '../../components/lithic/Tablet'
import { BrowseTab } from './BrowseTab'
import { InstalledTab } from './InstalledTab'

export interface GameViewProps {
  game: ModsGame
  profile: string
  onProfile: (profile: string) => void
  onNote: (message: string) => void
  onFailed: (message: string) => void
  onOpenMod: (modId: number, name: string) => void
  onApiKey: () => void
  onSetFolder: () => void
}

export function GameView({
  game,
  profile,
  onProfile,
  onNote,
  onFailed,
  onOpenMod,
  onApiKey,
  onSetFolder,
}: GameViewProps) {
  const t = useT()
  const job = useDaemon((state) => state.mods.job)
  const revision = useDaemon((state) => state.mods.revision)
  const error = useDaemon((state) => state.mods.error)
  const account = useDaemon((state) => state.mods.account)
  const setMods = useDaemon((state) => state.setMods)

  const tabsId = useId()
  const [tab, setTab] = useState<'installed' | 'browse'>('installed')
  const [installed, setInstalled] = useState<ModsInstalled | null>(null)
  const [updates, setUpdates] = useState<ModsUpdates | null>(null)
  const busy = Boolean(job)

  const loadInstalled = useCallback(() => {
    void modsInstalled({ game: game.id, profile })
      .then(setInstalled)
      .catch((failure: Error) => {
        setInstalled(null)
        onFailed(failure.message)
      })
  }, [game.id, profile, onFailed])

  const loadUpdates = useCallback(() => {
    if (!game.configured) {
      setUpdates(null)
      return
    }
    void modsUpdates({ game: game.id, profile })
      .then(setUpdates)
      .catch(() => setUpdates(null))
  }, [game.id, profile, game.configured])

  useEffect(() => {
    loadInstalled()
    loadUpdates()
  }, [loadInstalled, loadUpdates])

  // A finished install, removal or update bumps `revision`; the list read above
  // was from before it, so the page refetches instead of waiting for a remount.
  // The first render already loads above, so only a later change refetches.
  const seenRevision = useRef(revision)
  useEffect(() => {
    if (seenRevision.current === revision) return
    seenRevision.current = revision
    loadInstalled()
    loadUpdates()
  }, [revision, loadInstalled, loadUpdates])

  const deploy = async () => {
    try {
      await modsDeploy({ game: game.id, profile })
      pushNotice({ tone: 'becoming', title: t('Deploying profile'), detail: `${game.name} · ${profile}` })
    } catch (failure) {
      onFailed(errorMessage(failure))
    }
  }

  const archive = async () => {
    const path = await pickFile(t('Choose a mod archive'))
    if (!path) return
    try {
      await modsInstallArchive({ game: game.id, profile }, path)
      pushNotice({ tone: 'becoming', title: t('Installing mod archive') })
    } catch (failure) {
      onFailed(errorMessage(failure))
    }
  }

  const update = async (row: ModUpdate) => {
    try {
      await modsUpdate({ game: game.id, profile }, row.mod)
      pushNotice({ tone: 'becoming', title: `${t('Updating')} ${row.mod}` })
    } catch (failure) {
      onFailed(errorMessage(failure))
    }
  }

  const headerTone = job ? 'becoming' : game.deploy_active ? 'alive' : game.configured ? 'idle' : 'attention'

  return (
    <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
      <Slab
        tone={headerTone === 'idle' ? undefined : headerTone}
        title={game.name}
        subtitle={
          [
            game.nexus_domain ? `nexusmods.com/${game.nexus_domain}` : t('No Nexus domain linked'),
            game.path || t('Folder not set'),
          ]
            .filter(Boolean)
            .join(' · ')
        }
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
            {game.deploy_active ? (
              <Claim tone="alive">{t('Deployed')}</Claim>
            ) : !game.configured ? (
              <Claim tone="attention">{t('Needs folder')}</Claim>
            ) : null}
            <Claim mono>{profile || t('No profile')}</Claim>
          </div>
        }
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
          <Plaque
            kind="gold"
            icon="build"
            disabled={busy || !game.configured}
            onClick={() => void deploy()}
          >
            {game.deploy_active ? t('Deploy again') : t('Deploy')}
          </Plaque>
          <Plaque kind="line" size="small" disabled={busy || !game.configured} onClick={() => void archive()}>
            {t('Install archive')}
          </Plaque>
          {!game.configured ? (
            <Plaque kind="tonal" size="small" onClick={onSetFolder}>
              {t('Set folder')}
            </Plaque>
          ) : null}
          {game.deploy_active ? (
            <Plaque
              kind="quiet"
              size="small"
              disabled={busy}
              onClick={() => void modsRestore(game.id).catch((failure: Error) => onFailed(failure.message))}
            >
              {t('Restore')}
            </Plaque>
          ) : null}
          {account?.stored ? (
            <div style={{ marginInlineStart: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="l-type-caption" style={{ color: 'var(--lithic-fg2)' }}>
                {account.user ? `${t('Nexus')}: ${account.user}` : t('Nexus connected')}
              </span>
              <Plaque
                kind="quiet"
                size="small"
                onClick={() => {
                  void modsLogout().then(() => {
                    setMods({ account: { stored: false, premium: false } })
                    void refreshMods()
                  })
                }}
              >
                {t('Sign out')}
              </Plaque>
            </div>
          ) : null}
        </div>
      </Slab>

      {job ? <JobPanel /> : null}

      {updates?.updates.length ? (
        <Slab compact tone="attention" title={t('Mod updates available')}>
          <RowList>
            {updates.updates.map((row) => (
              <Tablet
                key={row.mod}
                compact
                tone="attention"
                title={row.mod}
                subtitle={`${row.installed_version} -> ${row.latest_version}`}
                trailing={
                  <Plaque kind="tonal" size="small" disabled={busy} onClick={() => void update(row)}>
                    {t('Update')}
                  </Plaque>
                }
              />
            ))}
          </RowList>
        </Slab>
      ) : null}

      {error ? (
        <Slab
          compact
          tone="failed"
          title={t('Action failed')}
          actions={
            <Plaque kind="quiet" size="small" onClick={() => setMods({ error: '' })}>
              {t('Dismiss')}
            </Plaque>
          }
        >
          <p className="l-type-body" style={{ margin: 0 }}>
            {error}
          </p>
        </Slab>
      ) : null}

      <Tabs
        value={tab}
        onChange={setTab}
        idPrefix={tabsId}
        ariaLabel={t('Mod views')}
        items={[
          {
            id: 'installed',
            label: t('Installed'),
            count: installed?.mods.length ?? 0,
            tabId: `${tabsId}-tab-installed`,
            panelId: `${tabsId}-panel-installed`,
          },
          {
            id: 'browse',
            label: t('Browse Nexus'),
            tabId: `${tabsId}-tab-browse`,
            panelId: `${tabsId}-panel-browse`,
          },
        ]}
      />

      <div
        role="tabpanel"
        id={`${tabsId}-panel-${tab}`}
        aria-labelledby={`${tabsId}-tab-${tab}`}
      >
        {tab === 'installed' ? (
          <InstalledTab
            game={game}
            target={{ game: game.id, profile }}
            installed={installed}
            onInstalled={setInstalled}
            onUpdates={setUpdates}
            onFailed={onFailed}
            onNote={onNote}
            busy={busy}
            onSelectProfile={onProfile}
          />
        ) : (
          <BrowseTab
            game={game}
            onOpenMod={(mod) => onOpenMod(mod.mod_id, mod.name)}
            onApiKey={onApiKey}
            onFailed={onFailed}
          />
        )}
      </div>
    </div>
  )
}
