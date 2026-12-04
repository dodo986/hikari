import { useEffect, useMemo, useState } from 'react'
import { checkUpdate } from './daemon/api'
import { createDaemonAutoStart } from './daemon/autoStart'
import { rpc, startDaemonLink } from './daemon/link'
import { startModsLink } from './daemon/modsLink'
import { useDaemon } from './daemon/store'
import { hasHost, startDaemon } from './host/bridge'
import { useT } from './i18n/t'
import { errorMessage } from './lib/errors'
import { useHotkeys } from './lib/hotkeys'
import { handlePendingLink } from './lib/pendingLink'
import { parseRoute, type Route } from './router'
import { PAGE_SPECS } from './theme/registry'
import { useAmbient } from './theme/useAmbient'
import { AppFrame } from './components/AppFrame'
import { ConfirmHost } from './components/lithic/Dialog'
import { Empty } from './components/lithic/Empty'
import { PlacardStack } from './components/lithic/PlacardStack'
import { Plaque } from './components/lithic/Plaque'
import { Working } from './components/lithic/Working'
import { pushNotice } from './components/lithic/notices'
import { SheetPage } from './components/sheet/SheetPage'
import { About } from './pages/About'
import { Accounts } from './pages/Accounts'
import { Downloads } from './pages/Downloads'
import { GameDetail } from './pages/GameDetail'
import { Library } from './pages/Library'
import { Mods } from './pages/Mods'
import { Now } from './pages/Now'
import { Settings } from './pages/Settings'

export function App() {
  const t = useT()
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  const [startingDaemon, setStartingDaemon] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<{ available: boolean; version?: string; notes?: string } | null>(null)
  const connection = useDaemon((state) => state.connection)
  const error = useDaemon((state) => state.error)
  const ambient = useAmbient()

  useHotkeys()

  useEffect(() => {
    document.documentElement.toggleAttribute('data-l-ambient', ambient)
    return () => document.documentElement.removeAttribute('data-l-ambient')
  }, [ambient])

  useEffect(() => {
    const sync = () => setRoute(parseRoute(window.location.hash))
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  useEffect(() => {
    const stopDaemon = startDaemonLink()
    const stopMods = startModsLink()
    return () => {
      stopDaemon()
      stopMods()
    }
  }, [])

  // Basic functions must not wait for a button: an offline window with a
  // desktop host starts its own daemon and reconnects.
  const autoStart = useMemo(
    () => createDaemonAutoStart({ hasHost, startDaemon, retry: () => rpc.retry() }),
    [],
  )
  useEffect(() => {
    autoStart(connection)
  }, [connection, autoStart])

  useEffect(() => {
    if (connection !== 'live') return
    void handlePendingLink()
      .then((problem) => {
        if (problem) pushNotice({ tone: 'failed', title: problem })
      })
      .catch(() => {})
    void checkUpdate()
      .then((res) => {
        setUpdateInfo(res)
        if (res.available) {
          pushNotice({
            tone: 'attention',
            title: res.version ? t('Hikari {version} is available', { version: res.version }) : t('Update available'),
            actionLabel: t('Settings'),
            durationMs: 0,
            action: () => {
              window.location.hash = '#/settings'
            },
          })
        }
      })
      .catch(() => {})
  }, [connection])

  const retryConnect = () => {
    rpc.retry()
  }

  const startLocalDaemon = async () => {
    setStartingDaemon(true)
    try {
      await startDaemon()
      rpc.retry()
    } catch (err) {
      pushNotice({ tone: 'failed', title: t('Could not start daemon'), detail: errorMessage(err) })
    } finally {
      setStartingDaemon(false)
    }
  }

  let body: React.ReactNode
  if (connection !== 'live') {
    body = (
      <SheetPage spec={PAGE_SPECS[route.page]}>
        {connection === 'connecting' ? (
          <Empty
            icon="sync"
            title={t('Connecting to Hikari daemon...')}
            body={t('Waiting for the local socket and library index.')}
            action={<Working active label={t('Connecting')} />}
          />
        ) : (
          <Empty
            icon="power_off"
            title={connection === 'unauthorized' ? t('Daemon token rejected') : t('Daemon offline')}
            body={
              error ||
              (connection === 'unauthorized'
                ? t('The running daemon endpoint does not match this session token.')
                : t('Start hikarid or retry connecting to the local daemon.'))
            }
            action={
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
                {connection === 'offline' ? (
                  <Plaque
                    kind="gold"
                    icon="play_arrow"
                    busy={startingDaemon}
                    onClick={() => void startLocalDaemon()}
                  >
                    {t('Start daemon')}
                  </Plaque>
                ) : null}
                <Plaque kind={connection === 'offline' ? 'line' : 'gold'} icon="refresh" onClick={retryConnect}>
                  {t('Retry')}
                </Plaque>
              </div>
            }
          />
        )}
      </SheetPage>
    )
  } else if (route.page === 'library') {
    body = <Library mode="library" />
  } else if (route.page === 'store') {
    body = <Library mode="store" />
  } else if (route.page === 'game' && route.store && route.id) {
    body = <GameDetail store={route.store} id={route.id} />
  } else if (route.page === 'mods') {
    body = <Mods />
  } else if (route.page === 'downloads') {
    body = <Downloads />
  } else if (route.page === 'accounts') {
    body = <Accounts />
  } else if (route.page === 'settings') {
    body = <Settings updateInfo={updateInfo} onUpdateFound={setUpdateInfo} />
  } else if (route.page === 'about') {
    body = <About />
  } else {
    body = <Now />
  }

  const routeStageKey =
    connection !== 'live'
      ? `conn:${connection}`
      : route.page === 'game'
        ? `game:${route.store ?? ''}:${route.id ?? ''}`
        : route.page

  return (
    <>
      <AppFrame route={route} updateAvailable={Boolean(updateInfo?.available)}>
        <div key={routeStageKey} className="l-route-enter">
          {body}
        </div>
      </AppFrame>
      <PlacardStack />
      <ConfirmHost />
    </>
  )
}
