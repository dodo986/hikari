import { useState } from 'react'
import { installTo } from '../daemon/api'
import type { Game, InstallInfo, InstallProgress } from '../daemon/types'
import { pickFolder } from '../host/bridge'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { formatBytes } from '../lib/format'
import { BladeProgress } from './lithic/Blade'
import { Claim } from './lithic/Claim'
import { pushNotice } from './lithic/notices'
import { Plaque } from './lithic/Plaque'
import { Slab } from './lithic/Slab'
import { PathField } from './lithic/TextField'

export interface InstallPanelProps {
  game: Game
  info: InstallInfo | null
  progress: InstallProgress | undefined
  onStarted: (note: string) => void
  onFailed: (message: string) => void
}

export function InstallPanel({ game, info, progress, onStarted, onFailed }: InstallPanelProps) {
  const t = useT()
  const [path, setPath] = useState(`${game.install_path ?? '$HOME/Games/Hikari'}`.replace('$HOME', '~'))
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const toggleDlc = (id: string) =>
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))

  const chooseFolder = async () => {
    const folder = await pickFolder(t('Choose install folder'))
    if (folder) setPath(folder)
  }

  const start = async () => {
    if (path.trim() === '' || busy) return
    setBusy(true)
    try {
      await installTo({ store: game.store, id: game.id }, path.trim(), game.platform ?? 'Windows', picked)
      pushNotice({ tone: 'becoming', title: t('Install started'), detail: game.title })
      onStarted(t('Installing'))
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const download = formatBytes(info?.download_size)
  const disk = formatBytes(info?.disk_size)

  return (
    <Slab
      title={t('Install location')}
      subtitle={t('Engine size estimates load before files are written to disk.')}
    >
      <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
        <PathField
          label={t('Destination folder')}
          value={path}
          onChange={setPath}
          onPick={chooseFolder}
          placeholder="~/Games/Hikari"
          wide
        />

        {download || disk ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
            {download ? (
              <Claim tone="idle" mono>
                {`${t('Download')}: ${download}`}
              </Claim>
            ) : null}
            {disk ? (
              <Claim tone="idle" mono>
                {`${t('On disk')}: ${disk}`}
              </Claim>
            ) : null}
          </div>
        ) : null}

        {info?.dlcs?.length ? (
          <div style={{ display: 'grid', gap: 'var(--lithic-space-s2)' }}>
            <span className="l-type-caption" style={{ color: 'var(--lithic-fg2)' }}>
              {t('Optional add-ons')}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
              {info.dlcs.map((dlc) => {
                const on = picked.includes(dlc.id)
                return (
                  <Plaque key={dlc.id} kind={on ? 'on' : 'line'} size="small" onClick={() => toggleDlc(dlc.id)}>
                    {dlc.title}
                  </Plaque>
                )
              })}
            </div>
          </div>
        ) : null}

        {progress ? (
          <div style={{ display: 'grid', gap: 'var(--lithic-space-s2)' }}>
            <BladeProgress value={progress.percent} tone={progress.state === 'failed' ? 'failed' : 'becoming'} />
            <span className="l-type-mono" style={{ color: 'var(--lithic-fg2)' }}>
              {[progress.state, typeof progress.percent === 'number' ? `${progress.percent.toFixed(1)}%` : '', progress.bytes]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <Plaque kind="gold" icon="download" busy={busy} disabled={path.trim() === ''} onClick={() => void start()}>
            {t('Start install')}
          </Plaque>
        </div>
      </div>
    </Slab>
  )
}
