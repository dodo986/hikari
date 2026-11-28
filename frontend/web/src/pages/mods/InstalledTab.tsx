import { useState } from 'react'
import {
  modsHealth,
  modsInstalled,
  modsMissing,
  modsRemove,
  modsRepair,
  modsToggle,
  modsUpdates,
  type ModsTarget,
} from '../../daemon/mods'
import type { ModFinding, ModMissing, ModsGame, ModsInstalled, ModsUpdates } from '../../daemon/types'
import { useT } from '../../i18n/t'
import { errorMessage } from '../../lib/errors'
import { Claim } from '../../components/lithic/Claim'
import { requestConfirm } from '../../components/lithic/confirmStore'
import { Empty } from '../../components/lithic/Empty'
import { pushNotice } from '../../components/lithic/notices'
import { Picker } from '../../components/lithic/Picker'
import { Plaque } from '../../components/lithic/Plaque'
import { Slab } from '../../components/lithic/Slab'
import { RowList, Tablet } from '../../components/lithic/Tablet'
import { Toggle } from '../../components/lithic/Toggle'

export interface InstalledTabProps {
  game: ModsGame
  target: ModsTarget
  installed: ModsInstalled | null
  onInstalled: (list: ModsInstalled | null) => void
  onUpdates: (updates: ModsUpdates | null) => void
  onFailed: (message: string) => void
  onNote: (message: string) => void
  busy: boolean
  onSelectProfile: (profile: string) => void
}

export function InstalledTab({
  game,
  target,
  installed,
  onInstalled,
  onUpdates,
  onFailed,
  onNote,
  busy,
  onSelectProfile,
}: InstalledTabProps) {
  const t = useT()
  const [health, setHealth] = useState<ModFinding[] | null>(null)
  const [missing, setMissing] = useState<ModMissing[] | null>(null)
  const [checking, setChecking] = useState('')
  const [loadingUpdates, setLoadingUpdates] = useState(false)

  const load = () => {
    void modsInstalled(target)
      .then(onInstalled)
      .catch((error: Error) => {
        onInstalled(null)
        onFailed(error.message)
      })
  }

  const checkHealth = async () => {
    setChecking('health')
    try {
      const result = await modsHealth(target)
      setHealth(result.findings ?? [])
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setChecking('')
    }
  }

  const repair = async () => {
    if (checking) return
    setChecking('repair')
    try {
      const result = await modsRepair(target)
      if (!result.job) onNote(result.detail || t('Nothing to repair'))
      else onNote(t('Repairing mods'))
      if (result.job) setHealth(null)
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setChecking('')
    }
  }

  const checkMissing = async () => {
    setChecking('missing')
    try {
      const result = await modsMissing(target)
      setMissing(result.missing ?? [])
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setChecking('')
    }
  }

  const checkUpdates = async () => {
    setLoadingUpdates(true)
    try {
      onUpdates(await modsUpdates(target))
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setLoadingUpdates(false)
    }
  }

  const toggle = async (name: string) => {
    if (busy) return
    try {
      const res = await modsToggle(target, name)
      load()
      pushNotice({
        tone: res.enabled ? 'alive' : 'idle',
        title: `${name}: ${res.enabled ? t('Enabled') : t('Disabled')}`,
        detail: t('Deploy to apply to the game folder.'),
        undo: async () => {
          await modsToggle(target, name)
          load()
        },
      })
    } catch (error) {
      onFailed(errorMessage(error))
    }
  }

  const removeMod = async (name: string) => {
    const ok = await requestConfirm({
      title: t('Uninstall mod?'),
      body: t('Remove {name} from this profile?', { name }),
      confirmLabel: t('Uninstall'),
      danger: true,
    })
    if (!ok) return
    try {
      await modsRemove(target, name)
      pushNotice({ tone: 'idle', title: `${t('Uninstalled')} ${name}` })
      load()
    } catch (error) {
      onFailed(errorMessage(error))
    }
  }

  const problems = (health ?? []).filter((finding) => finding.severity !== 'info')
  const mods = installed?.mods ?? []
  const currentProfile = installed?.profile || target.profile

  return (
    <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--lithic-space-s2)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
          {game.profiles.length > 1 ? (
            <Picker
              ariaLabel={t('Mod profile')}
              value={currentProfile}
              options={game.profiles.map((p) => ({ value: p, label: p }))}
              onChange={onSelectProfile}
            />
          ) : (
            <Claim mono>{currentProfile || t('Default profile')}</Claim>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
          <Plaque kind="quiet" size="small" icon="update" busy={loadingUpdates} onClick={() => void checkUpdates()}>
            {t('Check updates')}
          </Plaque>
          <Plaque kind="quiet" size="small" icon="build" busy={checking === 'health'} onClick={() => void checkHealth()}>
            {t('Check health')}
          </Plaque>
          <Plaque kind="quiet" size="small" icon="auto_fix_high" busy={checking === 'repair'} onClick={() => void repair()}>
            {t('Repair')}
          </Plaque>
          <Plaque kind="quiet" size="small" icon="link" busy={checking === 'missing'} onClick={() => void checkMissing()}>
            {t('Requirements')}
          </Plaque>
          <Plaque kind="quiet" size="small" icon="refresh" onClick={load}>
            {t('Refresh')}
          </Plaque>
        </div>
      </div>

      {health && problems.length === 0 ? (
        <Slab compact tone="alive" title={t('Loaders healthy')}>
          <p className="l-type-body" style={{ margin: 0 }}>
            {t('Every loader file is present in the game folder and reports logs.')}
          </p>
        </Slab>
      ) : null}

      {problems.length > 0 ? (
        <Slab compact tone="failed" title={t('Health issues found')}>
          <RowList>
            {problems.map((finding) => (
              <Tablet
                key={finding.id}
                compact
                tone={finding.severity === 'error' ? 'failed' : 'attention'}
                title={finding.detail}
                subtitle={finding.mod}
              />
            ))}
          </RowList>
        </Slab>
      ) : null}

      {missing && missing.length === 0 ? (
        <Slab compact tone="alive" title={t('Requirements satisfied')}>
          <p className="l-type-body" style={{ margin: 0 }}>
            {t('Every listed dependency is already installed.')}
          </p>
        </Slab>
      ) : null}

      {missing && missing.length > 0 ? (
        <Slab compact tone="attention" title={t('Missing dependencies')}>
          <RowList>
            {missing.map((entry) => (
              <Tablet
                key={entry.mod}
                compact
                tone="attention"
                title={entry.mod}
                subtitle={`${t('Needs')}: ${entry.needs
                  .map((need) => (need.external ? `${need.name} (${t('external')})` : need.name))
                  .join(', ')}`}
              />
            ))}
          </RowList>
        </Slab>
      ) : null}

      {installed && mods.length === 0 ? (
        <Empty
          icon="extension"
          title={t('No mods in this profile')}
          body={t('Browse Nexus or install an archive to populate this profile.')}
        />
      ) : (
        <RowList ariaLabel={t('Installed mods')}>
          {mods.map((mod, index) => (
            <Tablet
              key={mod.name}
              tone={mod.enabled ? 'alive' : 'idle'}
              title={mod.name}
              subtitle={`#${index + 1} · ${mod.enabled ? t('Enabled') : t('Disabled')}`}
              trailing={
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s3)' }}>
                  <Toggle
                    checked={mod.enabled}
                    label={`${t('Toggle')} ${mod.name}`}
                    disabled={busy}
                    onChange={() => void toggle(mod.name)}
                  />
                  <Plaque
                    kind="dangerLine"
                    size="small"
                    disabled={busy}
                    onClick={() => void removeMod(mod.name)}
                  >
                    {t('Uninstall')}
                  </Plaque>
                </div>
              }
            />
          ))}
        </RowList>
      )}
    </div>
  )
}
