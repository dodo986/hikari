import { useEffect, useState } from 'react'
import { installWine, removeWine, wineReleases, wineVersions } from '../daemon/api'
import { rpc } from '../daemon/link'
import type { WineRelease, WineVersion } from '../daemon/types'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { formatBytes } from '../lib/format'
import { BladeProgress } from './lithic/Blade'
import { Claim } from './lithic/Claim'
import { requestConfirm } from './lithic/confirmStore'
import { Disclosure } from './lithic/Disclosure'
import { pushNotice } from './lithic/notices'
import { Plaque } from './lithic/Plaque'
import { Slab } from './lithic/Slab'
import { RowList, Tablet } from './lithic/Tablet'

export interface WinePanelProps {
  onEnginesChanged: () => void
}

export function WinePanel({ onEnginesChanged }: WinePanelProps) {
  const t = useT()
  const [versions, setVersions] = useState<WineVersion[]>([])
  const [releases, setReleases] = useState<WineRelease[]>([])
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('')
  const [percent, setPercent] = useState<number | null>(null)
  const [bad, setBad] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = () => {
    void wineVersions()
      .then((result) => setVersions(result.versions ?? []))
      .catch(() => setVersions([]))
  }

  useEffect(load, [])

  useEffect(() => {
    const off = rpc.on('wine.progress', (params) => {
      const event = params as {
        tag?: string
        phase?: string
        percent?: number
        done?: boolean
        error?: string
        name?: string
      }
      setBad(Boolean(event.error))
      if (event.done) {
        setBusy(false)
        setPercent(null)
        const text = event.error ? event.error : `${t('Installed')} ${event.name ?? event.tag ?? ''}`.trim()
        setStatus(text)
        pushNotice({
          tone: event.error ? 'failed' : 'alive',
          title: text,
        })
        load()
        onEnginesChanged()
        return
      }
      if (event.error) {
        setBusy(false)
        setPercent(null)
        setStatus(event.error)
        return
      }
      setPercent(typeof event.percent === 'number' ? event.percent : null)
      const pctText = typeof event.percent === 'number' ? `${Math.round(event.percent)}%` : ''
      setStatus([event.phase, pctText, event.tag].filter(Boolean).join(' · '))
    })
    return off
  }, [onEnginesChanged, t])

  const onToggleReleases = async (next: boolean) => {
    setOpen(next)
    if (!next || releases.length > 0) return
    setBad(false)
    setStatus(t('Loading releases...'))
    try {
      const result = await wineReleases()
      setReleases((result.releases ?? []).slice(0, 8))
      setStatus('')
    } catch (error) {
      setBad(true)
      setStatus(errorMessage(error))
    }
  }

  const download = async (release: WineRelease) => {
    if (busy) return
    setBusy(true)
    setBad(false)
    setStatus(t('Starting download'))
    try {
      await installWine(release.tag)
    } catch (error) {
      setBusy(false)
      setBad(true)
      setStatus(errorMessage(error))
    }
  }

  const remove = async (version: WineVersion) => {
    if (busy) return
    const ok = await requestConfirm({
      title: t('Remove Wine build?'),
      body: t('Remove {name} from Hikari? Games configured to use it will fall back to system Wine.', {
        name: version.name,
      }),
      confirmLabel: t('Remove build'),
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    setBad(false)
    try {
      await removeWine(version.name)
      pushNotice({ tone: 'idle', title: `${t('Removed')} ${version.name}` })
      setStatus('')
      load()
      onEnginesChanged()
    } catch (error) {
      setBad(true)
      setStatus(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Slab
      title={t('Installed builds')}
      subtitle={t('Compatibility layers Hikari can launch Windows titles with.')}
    >
      {versions.length === 0 ? (
        <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg3)' }}>
          {t('No compatibility builds detected.')}
        </p>
      ) : (
        <RowList ariaLabel={t('Installed Wine builds')}>
          {versions.map((version) => (
            <Tablet
              key={version.bin}
              compact
              icon={version.type === 'proton' ? 'terminal' : 'build'}
              title={version.name}
              subtitle={version.bin}
              badge={
                <Claim tone={version.source === 'hikari' ? 'alive' : 'idle'} flake={false} mono>
                  {`${version.type === 'proton' ? t('Proton') : t('Wine')} · ${version.source || 'system'}`}
                </Claim>
              }
              trailing={
                version.source === 'hikari' ? (
                  <Plaque kind="dangerLine" size="small" disabled={busy} onClick={() => void remove(version)}>
                    {t('Remove')}
                  </Plaque>
                ) : undefined
              }
            />
          ))}
        </RowList>
      )}

      {busy && percent !== null ? <BladeProgress value={percent} tone="becoming" /> : null}
      {status ? (
        <p
          className="l-type-caption"
          style={{ margin: 0, color: bad ? 'var(--lithic-jasper)' : 'var(--lithic-fg2)' }}
        >
          {status}
        </p>
      ) : null}

      <Disclosure
        label={t('Download Proton builds')}
        meta={releases.length ? `${releases.length} ${t('available')}` : undefined}
        open={open}
        onOpenChange={(next) => void onToggleReleases(next)}
      >
        <RowList ariaLabel={t('Available Proton releases')}>
          {releases.map((release) => (
            <Tablet
              key={release.tag}
              compact
              title={release.tag}
              subtitle={[release.variant, formatBytes(release.size)].filter(Boolean).join(' · ')}
              trailing={
                <Plaque kind="line" size="small" icon="download" busy={busy} onClick={() => void download(release)}>
                  {t('Install')}
                </Plaque>
              }
            />
          ))}
        </RowList>
      </Disclosure>
    </Slab>
  )
}
