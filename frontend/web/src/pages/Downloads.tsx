import { useMemo, useState } from 'react'
import { cancelInstall, stopGame } from '../daemon/api'
import { gameKey, useDaemon } from '../daemon/store'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { formatPercent, formatSpeed } from '../lib/format'
import { href } from '../router'
import { PAGE_SPECS } from '../theme/registry'
import { GameArt } from '../components/GameArt'
import { BladeProgress } from '../components/lithic/Blade'
import { Claim } from '../components/lithic/Claim'
import { Empty } from '../components/lithic/Empty'
import { Plaque } from '../components/lithic/Plaque'
import { Section } from '../components/lithic/Section'
import { Slab } from '../components/lithic/Slab'
import { RowList, Tablet } from '../components/lithic/Tablet'
import { Folio } from '../components/sheet/Folio'
import { SheetPage } from '../components/sheet/SheetPage'

const FINISHED = new Set(['error', 'canceled', 'failed', 'cancelled'])

export function Downloads() {
  const t = useT()
  const installs = useDaemon((state) => state.installs)
  const clearProgress = useDaemon((state) => state.clearProgress)
  const running = useDaemon((state) => state.running)
  const games = useDaemon((state) => state.games)
  const [error, setError] = useState('')

  const rows = useMemo(() => Object.values(installs), [installs])
  const playing = useMemo(() => Object.values(running), [running])
  const byKey = useMemo(() => new Map(games.map((g) => [gameKey(g.store, g.id), g])), [games])

  const title = (store: string, id: string): string => byKey.get(gameKey(store, id))?.title ?? id
  const active = rows.length + playing.length > 0

  return (
    <SheetPage
      spec={PAGE_SPECS.downloads}
      badge={
        <Claim tone={active ? 'becoming' : 'idle'} mono>
          {`${rows.length} ${t('transfers')} · ${playing.length} ${t('running')}`}
        </Claim>
      }
    >
      {error ? (
        <Slab compact tone="failed" title={t('Action failed')}>
          <p className="l-type-body" style={{ margin: 0 }}>
            {error}
          </p>
        </Slab>
      ) : null}

      {!active ? (
        <div style={{ display: 'grid', justifyItems: 'center' }}>
          <Folio index="04" kanji={PAGE_SPECS.downloads.kanji} />
          <Empty
            icon="download"
            title={t('Nothing running or downloading')}
            body={t('Started installs and open game sessions appear here with speed and exit controls.')}
            action={
              <Plaque kind="line" href={href({ page: 'library' })}>
                {t('Open Library')}
              </Plaque>
            }
          />
        </div>
      ) : null}

      {playing.length > 0 ? (
        <Section index="01" kicker={t('Active sessions')} title={t('Playing now')}>
          <RowList ariaLabel={t('Running games')}>
            {playing.map((event) => {
              const g = byKey.get(gameKey(event.store, event.id))
              return (
                <Tablet
                  key={`run-${gameKey(event.store, event.id)}`}
                  tone="alive"
                  title={title(event.store, event.id)}
                  subtitle={[
                    event.store.toUpperCase(),
                    event.state === 'launching' ? t('Starting') : t('Running'),
                    event.pid ? `PID ${event.pid}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  mark={g ? <GameArt game={g} variant="thumb" width={96} /> : undefined}
                  href={href({ page: 'game', store: event.store, id: event.id })}
                  trailing={
                    <Plaque
                      kind="line"
                      size="small"
                      icon="stop"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        void stopGame({ store: event.store, id: event.id }).catch((failure: unknown) =>
                          setError(errorMessage(failure)),
                        )
                      }}
                    >
                      {t('Stop')}
                    </Plaque>
                  }
                />
              )
            })}
          </RowList>
        </Section>
      ) : null}

      {rows.length > 0 ? (
        <Section index="02" kicker={t('Queue')} title={t('Installs and updates')}>
          <div style={{ display: 'grid', gap: 'var(--lithic-space-s3)' }}>
            {rows.map((progress) => {
              const g = byKey.get(gameKey(progress.store, progress.id))
              const k = gameKey(progress.store, progress.id)
              const percent = typeof progress.percent === 'number' ? progress.percent : null
              const finished = FINISHED.has(progress.state ?? '')
              const tone = progress.state === 'failed' || progress.state === 'error' ? 'failed' : finished ? 'idle' : 'becoming'
              const meta = [
                progress.store.toUpperCase(),
                progress.state,
                formatPercent(percent),
                progress.bytes ?? '',
                progress.eta ? `${t('ETA')} ${progress.eta}` : '',
                formatSpeed(progress.down_speed),
              ]
                .filter(Boolean)
                .join(' · ')

              return (
                <Slab
                  key={`dl-${k}`}
                  tone={tone === 'idle' ? undefined : tone}
                  title={title(progress.store, progress.id)}
                  subtitle={meta}
                  actions={
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {g ? <GameArt game={g} variant="thumb" width={64} /> : null}
                      {finished ? (
                        <Plaque kind="quiet" size="small" onClick={() => clearProgress(k)}>
                          {t('Dismiss')}
                        </Plaque>
                      ) : (
                        <Plaque
                          kind="dangerLine"
                          size="small"
                          onClick={() =>
                            void cancelInstall({ store: progress.store, id: progress.id }).catch((failure: unknown) =>
                              setError(errorMessage(failure)),
                            )
                          }
                        >
                          {t('Cancel')}
                        </Plaque>
                      )}
                    </div>
                  }
                >
                  {!finished ? <BladeProgress value={percent} tone={tone} label={title(progress.store, progress.id)} /> : null}
                </Slab>
              )
            })}
          </div>
        </Section>
      ) : null}
    </SheetPage>
  )
}
