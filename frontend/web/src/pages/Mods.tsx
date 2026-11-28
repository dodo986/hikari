import { useCallback, useEffect, useState } from 'react'
import { modsDownloads, modsInstallArchive, modsInstallFile, modsSetup, nexusFilePage } from '../daemon/mods'
import { chooseModsFolder, refreshMods } from '../daemon/modsLink'
import { useDaemon } from '../daemon/store'
import type { ModFile, ModsGame } from '../daemon/types'
import { openUrl } from '../host/bridge'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { navigate, parseRoute } from '../router'
import { PAGE_SPECS } from '../theme/registry'
import { JobPanel } from '../components/JobPanel'
import { ModFilesDialog } from '../components/ModFilesDialog'
import { NexusKeyDialog } from '../components/NexusKeyDialog'
import { Claim } from '../components/lithic/Claim'
import { Empty } from '../components/lithic/Empty'
import { pushNotice } from '../components/lithic/notices'
import { Plaque } from '../components/lithic/Plaque'
import { Slab } from '../components/lithic/Slab'
import { SplitSheetPage } from '../components/sheet/SheetPage'
import { GameList, profileOf } from './mods/GameList'
import { GameView } from './mods/GameView'

export function Mods() {
  const t = useT()
  const status = useDaemon((state) => state.mods.status)
  const games = useDaemon((state) => state.mods.games)
  const account = useDaemon((state) => state.mods.account)
  const job = useDaemon((state) => state.mods.job)
  const error = useDaemon((state) => state.mods.error)
  const setMods = useDaemon((state) => state.setMods)
  const connection = useDaemon((state) => state.connection)

  const [openId, setOpenId] = useState(() => parseRoute(window.location.hash).game ?? '')
  const [profiles, setProfiles] = useState<Record<string, string>>({})
  const [files, setFiles] = useState<{ open: boolean; modId: number; name: string }>({
    open: false,
    modId: 0,
    name: '',
  })
  const [keyOpen, setKeyOpen] = useState(false)
  const [waiting, setWaiting] = useState<{
    gameId: string
    profile: string
    modId: number
    fileId: number
    label: string
  } | null>(null)

  useEffect(() => {
    const sync = () => {
      const wanted = parseRoute(window.location.hash).game ?? ''
      setOpenId((current) => (current === wanted ? current : wanted))
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  useEffect(() => {
    if (connection !== 'live') return
    void refreshMods()
  }, [connection])

  // Auto-select first configured game in split view if no hash subgame is selected yet
  useEffect(() => {
    if (openId || games.length === 0) return
    const first = games.find((g) => g.configured) ?? games[0]
    if (first) setOpenId(first.id)
  }, [openId, games])

  const say = useCallback((text: string) => pushNotice({ tone: 'alive', title: text }), [])
  const fail = useCallback((message: string) => {
    setMods({ error: message })
    pushNotice({ tone: 'failed', title: t('Mods error'), detail: message })
  }, [setMods, t])

  const game = games.find((entry) => entry.id === openId) ?? null
  const busy = Boolean(job)
  const readyCount = games.filter((entry) => entry.configured).length

  useEffect(() => {
    if (!waiting) return
    let ticks = 0
    const timer = window.setInterval(() => {
      ticks += 1
      void modsDownloads({ game: waiting.gameId, profile: '' }, waiting.modId, waiting.fileId)
        .then(async (result) => {
          if (!result.found) {
            if (ticks >= 300) {
              window.clearInterval(timer)
              setWaiting(null)
              fail(t('Nothing arrived from the browser in 15 minutes; retry from the open Nexus tab if needed.'))
            }
            return
          }
          window.clearInterval(timer)
          setWaiting(null)
          await modsInstallArchive({ game: waiting.gameId, profile: waiting.profile }, result.found)
        })
        .catch((err: unknown) => {
          window.clearInterval(timer)
          setWaiting(null)
          fail(errorMessage(err))
        })
    }, 3000)
    return () => window.clearInterval(timer)
  }, [waiting, fail, t])

  const installFile = async (file: ModFile) => {
    if (!game) return
    const target = { game: game.id, profile: profileOf(game, profiles) }
    setFiles({ open: false, modId: 0, name: '' })
    const domain = game.nexus_domain ?? ''
    if (account && !account.premium) {
      if (!domain) {
        fail(t('This game has no Nexus domain, so the file page cannot be opened.'))
        return
      }
      void openUrl(nexusFilePage(domain, files.modId, file.file_id))
      setWaiting({ gameId: game.id, profile: target.profile, modId: files.modId, fileId: file.file_id, label: file.name })
      return
    }
    try {
      await modsInstallFile(target, files.modId, file.file_id)
      say(`${t('Downloading')} ${file.name}`)
    } catch (failure) {
      fail(errorMessage(failure))
    }
  }

  const setFolder = (target: ModsGame) =>
    chooseModsFolder(target, t('Choose the game folder'), t('Folder saved'), say, fail)

  return (
    <SplitSheetPage
      spec={PAGE_SPECS.mods}
      place={game ? `${PAGE_SPECS.mods.place} · ${game.name}` : PAGE_SPECS.mods.place}
      badge={
        status ? (
          <Claim tone={status.available ? 'alive' : 'failed'} mono>
            {status.available ? `${readyCount} ${t('ready')}` : t('Backend offline')}
          </Claim>
        ) : undefined
      }
      actions={
        <Plaque kind="quiet" size="small" icon="refresh" busy={busy} onClick={() => void refreshMods()}>
          {t('Refresh')}
        </Plaque>
      }
      listPane={
        <GameList
          selectedId={game?.id}
          onOpen={(entry) => {
            setOpenId(entry.id)
            navigate({ page: 'mods', game: entry.id })
          }}
          onNote={say}
          onFailed={fail}
        />
      }
      workPane={
        <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
          {status && !status.available ? (
            <Slab
              tone="attention"
              title={t('Modding backend unavailable')}
              subtitle={status.reason}
              actions={
                <Plaque kind="gold" size="small" disabled={busy} onClick={() => void modsSetup()}>
                  {t('Set up backend')}
                </Plaque>
              }
            >
              <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
                {t('Hikari installs the Python packages inside its isolated tools directory once.')}
              </p>
            </Slab>
          ) : null}

          {waiting ? (
            <Slab
              compact
              tone="attention"
              title={t('Waiting for browser download')}
              subtitle={waiting.label}
              actions={
                <Plaque kind="quiet" size="small" onClick={() => setWaiting(null)}>
                  {t('Cancel')}
                </Plaque>
              }
            >
              <p className="l-type-body" style={{ margin: 0 }}>
                {t('Click Mod Manager download on the open Nexus page; Hikari installs it once downloaded.')}
              </p>
            </Slab>
          ) : null}

          {!game ? (
            <>
              {job ? <JobPanel /> : null}
              {error ? (
                <Slab
                  compact
                  tone="failed"
                  title={t('Backend message')}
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
              <Empty
                icon="extension"
                title={t('Pick a game to manage mods')}
                body={t('Select a configured game from the left pane to deploy profiles or browse Nexus.')}
              />
            </>
          ) : (
            <div key={game.id} className="l-panel-enter">
              <GameView
                game={game}
                profile={profileOf(game, profiles)}
                onProfile={(profile) => setProfiles((current) => ({ ...current, [game.id]: profile }))}
                onNote={say}
                onFailed={fail}
                onOpenMod={(modId, name) => setFiles({ open: true, modId, name })}
                onApiKey={() => setKeyOpen(true)}
                onSetFolder={() => void setFolder(game)}
              />
            </div>
          )}

          <ModFilesDialog
            open={files.open}
            game={game?.id ?? ''}
            modId={files.modId}
            modName={files.name}
            busy={busy}
            onClose={() => setFiles({ open: false, modId: 0, name: '' })}
            onInstall={(file) => void installFile(file)}
          />
          <NexusKeyDialog
            open={keyOpen}
            onClose={() => setKeyOpen(false)}
            onStored={() => void refreshMods()}
            onFailed={fail}
          />
        </div>
      }
    />
  )
}
