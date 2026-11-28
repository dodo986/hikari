import { useCallback, useEffect, useState } from 'react'
import { modsBrowse, modsLogin } from '../../daemon/mods'
import { useDaemon } from '../../daemon/store'
import type { Mod, ModsBrowse, ModsGame } from '../../daemon/types'
import { useT } from '../../i18n/t'
import { errorMessage } from '../../lib/errors'
import { compact, day } from '../../lib/format'
import { Claim } from '../../components/lithic/Claim'
import { Plaque } from '../../components/lithic/Plaque'
import { Segmented } from '../../components/lithic/Segmented'
import { Slab } from '../../components/lithic/Slab'
import { SearchField } from '../../components/lithic/TextField'

export interface BrowseTabProps {
  game: ModsGame
  onOpenMod: (mod: Mod) => void
  onApiKey: () => void
  onFailed: (message: string) => void
}

const SORTS = [
  { value: 'created', label: 'New' },
  { value: 'updated', label: 'Updated' },
  { value: 'downloads', label: 'Popular' },
  { value: 'endorsements', label: 'Endorsed' },
] as const

type SortKey = (typeof SORTS)[number]['value']

export function BrowseTab({ game, onOpenMod, onApiKey, onFailed }: BrowseTabProps) {
  const t = useT()
  const account = useDaemon((state) => state.mods.account)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('downloads')
  const [result, setResult] = useState<ModsBrowse | null>(null)
  const [searching, setSearching] = useState(false)

  const search = useCallback(
    async (page: number, replace: boolean, terms: string, order: SortKey) => {
      setSearching(true)
      try {
        const reply = await modsBrowse(game.id, terms, order, page)
        setResult((current) =>
          replace || !current ? reply : { ...reply, results: [...current.results, ...reply.results] },
        )
        if (reply.error) onFailed(reply.error)
      } catch (error) {
        onFailed(errorMessage(error))
      } finally {
        setSearching(false)
      }
    },
    [game.id, onFailed],
  )

  useEffect(() => {
    setQuery('')
    setSort('downloads')
    setResult(null)
  }, [game.id])

  useEffect(() => {
    if (!account?.stored) return
    void search(0, true, '', 'downloads')
  }, [account?.stored, search])

  if (!account) return null

  if (!account.stored) {
    return (
      <Slab
        title={t('Sign in to Nexus')}
        subtitle={t('Browser SSO authorizes the session automatically, or paste a personal API key.')}
        actions={
          <div style={{ display: 'flex', gap: 'var(--lithic-space-s2)' }}>
            <Plaque kind="line" size="small" onClick={onApiKey}>
              {t('Use API key')}
            </Plaque>
            <Plaque kind="gold" size="small" onClick={() => void modsLogin()}>
              {t('Sign in')}
            </Plaque>
          </div>
        }
      />
    )
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void search(0, true, query, sort)
        }}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--lithic-space-s3)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('Search Nexus...')}
            ariaLabel={t('Search Nexus')}
          />
          <Plaque type="submit" kind="tonal" size="small" busy={searching}>
            {t('Search')}
          </Plaque>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lithic-space-s3)' }}>
          <Segmented
            ariaLabel={t('Nexus sort order')}
            value={sort}
            options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))}
            onChange={(next) => {
              setSort(next)
              void search(0, true, query, next)
            }}
          />
          {result ? (
            <span className="l-type-mono l-numeric" style={{ color: 'var(--lithic-fg3)' }}>
              {`${result.results.length} ${t('mods')}`}
            </span>
          ) : null}
        </div>
      </form>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
          gap: 'var(--lithic-space-s3)',
        }}
      >
        {(result?.results ?? []).map((mod) => (
          <div key={mod.mod_id} className="l-focus-ring" style={{ ['--l-cut' as string]: 'var(--lithic-cut-mid)' }}>
            <button
              type="button"
              onClick={() => onOpenMod(mod)}
              className="l-cut"
              style={{
                ['--l-cut' as string]: 'var(--lithic-cut-mid)',
                ['--l-fill' as string]: 'var(--lithic-pane-card)',
                ['--l-stroke' as string]: 'var(--lithic-pane-card-stroke)',
                ['--l-stroke-width' as string]: 'var(--lithic-size-hairline)',
                display: 'grid',
                gridTemplateRows: 'auto 1fr',
                textAlign: 'start',
                inlineSize: '100%',
                blockSize: '100%',
                padding: 0,
                cursor: 'pointer',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  aspectRatio: '16 / 9',
                  background: 'var(--lithic-stone3)',
                  overflow: 'hidden',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {mod.picture_url ? (
                  <img
                    src={mod.picture_url}
                    alt=""
                    loading="lazy"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <span className="l-type-section" style={{ color: 'var(--lithic-fg3)' }}>
                    {mod.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div style={{ display: 'grid', gap: '6px', padding: '12px 14px', alignContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                  <span className="l-type-title" style={{ color: 'var(--lithic-fg)' }}>
                    {mod.name}
                  </span>
                  {mod.adult ? <Claim tone="failed">{t('Adult')}</Claim> : null}
                </div>
                <span className="l-type-caption" style={{ color: 'var(--lithic-fg2)' }}>
                  {[
                    mod.author || t('Unknown author'),
                    mod.updated ? day(mod.updated) : mod.created ? day(mod.created) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {mod.summary ? (
                  <span
                    className="l-type-detail"
                    style={{
                      color: 'var(--lithic-fg3)',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {mod.summary}
                  </span>
                ) : null}
                <span className="l-type-mono-sm l-numeric" style={{ color: 'var(--lithic-fg3)' }}>
                  {[mod.version, `${compact(mod.downloads)} ↓`, `${compact(mod.endorsements)} ♥`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            </button>
          </div>
        ))}
      </div>

      {result?.more && result.results.length > 0 ? (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Plaque
            kind="line"
            size="small"
            busy={searching}
            onClick={() => void search(result.page + 1, false, query, sort)}
          >
            {t('Load more')}
          </Plaque>
        </div>
      ) : null}
    </div>
  )
}
