import { useCallback, useState } from 'react'
import { applyUpdate, checkUpdate } from '../daemon/api'
import { refreshStatus } from '../daemon/link'
import { useDaemon } from '../daemon/store'
import { hasStyleSettings, openStyleSettings } from '../host/bridge'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { middle } from '../lib/text'
import { useTheme } from '../theme/palette'
import { PAGE_SPECS } from '../theme/registry'
import { DiagnosticsPanel } from '../components/DiagnosticsPanel'
import { EngineGrid } from '../components/EngineGrid'
import { SecretPanel } from '../components/SecretPanel'
import { WinePanel } from '../components/WinePanel'
import { Claim } from '../components/lithic/Claim'
import { Facts } from '../components/lithic/Facts'
import { pushNotice } from '../components/lithic/notices'
import { Plaque } from '../components/lithic/Plaque'
import { Section } from '../components/lithic/Section'
import { SectionIndex, type IndexEntry } from '../components/lithic/SectionIndex'
import { Slab } from '../components/lithic/Slab'
import { SheetPage } from '../components/sheet/SheetPage'
import styles from './Settings.module.css'

function uptime(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return '0s'
  if (seconds < 60) return `${Math.floor(seconds)}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}

export interface SettingsProps {
  updateInfo?: { available: boolean; version?: string; notes?: string } | null
  onUpdateFound?: (info: { available: boolean; version?: string; notes?: string } | null) => void
}

export function Settings({ updateInfo, onUpdateFound }: SettingsProps) {
  const t = useT()
  const status = useDaemon((state) => state.status)
  const theme = useTheme()
  const [activeId, setActiveId] = useState('daemon')
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [applyingUpdate, setApplyingUpdate] = useState(false)

  const onEnginesChanged = useCallback(() => void refreshStatus(), [])

  const entries: IndexEntry[] = [
    { id: 'daemon', index: '01', label: t('Daemon') },
    { id: 'appearance', index: '02', label: t('Appearance') },
    { id: 'wine', index: '03', label: t('Wine & Proton') },
    { id: 'engines', index: '04', label: t('Engines') },
    { id: 'artwork', index: '05', label: t('Artwork') },
    { id: 'diagnostics', index: '06', label: t('Diagnostics') },
  ]

  const jumpTo = (id: string) => {
    setActiveId(id)
    document
      .getElementById(`settings-${id}`)
      ?.scrollIntoView({ behavior: theme.reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }

  const runCheckUpdate = async () => {
    setCheckingUpdate(true)
    try {
      const result = await checkUpdate()
      onUpdateFound?.(result)
      pushNotice({
        tone: result.available ? 'attention' : 'alive',
        title: result.available
          ? `${t('Update available')}: ${result.version ?? ''}`.trim()
          : t('Hikari is up to date'),
      })
    } catch (err) {
      pushNotice({ tone: 'failed', title: t('Update check failed'), detail: errorMessage(err) })
    } finally {
      setCheckingUpdate(false)
    }
  }

  const runApplyUpdate = async () => {
    setApplyingUpdate(true)
    try {
      await applyUpdate()
      pushNotice({ tone: 'becoming', title: t('Applying update...') })
    } catch (err) {
      pushNotice({ tone: 'failed', title: t('Update failed'), detail: errorMessage(err) })
    } finally {
      setApplyingUpdate(false)
    }
  }

  const desktopStyleSupported = hasStyleSettings()

  return (
    <SheetPage spec={PAGE_SPECS.settings}>
      <div className={styles.layout}>
        <SectionIndex entries={entries} activeId={activeId} onSelect={jumpTo} ariaLabel={t('Settings sections')} />

        <div className={styles.sections}>
          <Section
            id="settings-daemon"
            index="01"
            kicker={t('Runtime')}
            title={t('Daemon')}
            summary={t('One background process owns the socket, library index and engine runs.')}
            actions={
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
                <Plaque kind="line" size="small" busy={checkingUpdate} onClick={() => void runCheckUpdate()}>
                  {t('Check updates')}
                </Plaque>
                {updateInfo?.available ? (
                  <Plaque kind="gold" size="small" busy={applyingUpdate} onClick={() => void runApplyUpdate()}>
                    {t('Apply update')}
                  </Plaque>
                ) : null}
              </div>
            }
          >
            <Slab>
              <Facts
                items={[
                  { label: t('Version'), value: status ? `hikari ${status.version}` : 'hikari', mono: true },
                  { label: t('Commit'), value: status?.commit, mono: true },
                  { label: t('Uptime'), value: status ? uptime(status.uptime_seconds) : undefined, mono: true },
                  { label: t('Socket'), value: status?.socket ? middle(status.socket, 56) : undefined, mono: true, copyText: status?.socket },
                ]}
              />
            </Slab>
          </Section>

          <Section
            id="settings-appearance"
            index="02"
            kicker={t('Desktop follow')}
            title={t('Appearance')}
            summary={t('Style, colour source, mode, contrast and motion follow Ryoku desktop settings automatically.')}
            actions={
              desktopStyleSupported ? (
                <Plaque kind="line" size="small" icon="open_in_new" onClick={() => void openStyleSettings()}>
                  {t('Open desktop style settings')}
                </Plaque>
              ) : undefined
            }
          >
            <Slab
              actions={
                <Claim tone="alive" mono>
                  {theme.design}
                </Claim>
              }
            >
              <Facts
                items={[
                  { label: t('Style'), value: theme.design, mono: true },
                  { label: t('Colours'), value: `${theme.colours} (${theme.source})`, mono: true },
                  { label: t('Mode'), value: theme.mode, mono: true },
                  { label: t('Contrast'), value: theme.contrast, mono: true },
                  { label: t('Tint'), value: theme.tint, mono: true },
                  { label: t('Japanese gloss'), value: theme.gloss ? t('Shown') : t('Hidden') },
                  { label: t('Motion'), value: theme.reduceMotion ? t('Reduced') : t('Standard') },
                  { label: t('Edition'), value: theme.edition || undefined, mono: true },
                ]}
              />
            </Slab>
          </Section>

          <Section
            id="settings-wine"
            index="03"
            kicker={t('Compatibility')}
            title={t('Wine & Proton')}
            summary={t('System and Hikari-managed builds used to run Windows games.')}
          >
            <WinePanel onEnginesChanged={onEnginesChanged} />
          </Section>

          <Section
            id="settings-engines"
            index="04"
            kicker={t('Backends')}
            title={t('Engines')}
            summary={t('Storefront and translation binaries detected in PATH or Hikari tools.')}
          >
            <EngineGrid engines={status?.engines} />
          </Section>

          <Section
            id="settings-artwork"
            index="05"
            kicker={t('Metadata')}
            title={t('Artwork')}
          >
            <SecretPanel />
          </Section>

          <Section
            id="settings-diagnostics"
            index="06"
            kicker={t('Telemetry & Logs')}
            title={t('Diagnostics')}
          >
            <DiagnosticsPanel />
          </Section>
        </div>
      </div>
    </SheetPage>
  )
}
