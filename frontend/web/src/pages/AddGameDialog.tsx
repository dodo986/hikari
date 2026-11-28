import { useEffect, useRef, useState } from 'react'
import { searchArtwork } from '../daemon/api'
import { refreshLibrary, rpc } from '../daemon/link'
import { pickFile } from '../host/bridge'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { Dialog, dialogLayoutStyles } from '../components/lithic/Dialog'
import { pushNotice } from '../components/lithic/notices'
import { Plaque } from '../components/lithic/Plaque'
import { Segmented } from '../components/lithic/Segmented'
import { Claim } from '../components/lithic/Claim'
import { PathField, TextField } from '../components/lithic/TextField'

export interface AddGameDialogProps {
  open: boolean
  onClose: () => void
}

interface Candidate {
  url: string
  thumb?: string
  label?: string
  description?: string
  title?: string
  name?: string
}

export function AddGameDialog({ open, onClose }: AddGameDialogProps) {
  const t = useT()
  const [title, setTitle] = useState('')
  const [executable, setExecutable] = useState('')
  const [platform, setPlatform] = useState<'linux' | 'windows'>('linux')
  const [covers, setCovers] = useState<Candidate[]>([])
  const [cover, setCover] = useState('')
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState(false)
  const [searching, setSearching] = useState(false)
  const [adding, setAdding] = useState(false)
  const [addedNeedsRefresh, setAddedNeedsRefresh] = useState(false)
  const sessionRef = useRef(0)
  const searchReqRef = useRef(0)
  const titleRef = useRef(title)
  titleRef.current = title

  const reset = () => {
    searchReqRef.current += 1
    setTitle('')
    setExecutable('')
    setPlatform('linux')
    setCovers([])
    setCover('')
    setNote('')
    setFailed(false)
    setSearching(false)
    setAdding(false)
    setAddedNeedsRefresh(false)
  }

  useEffect(() => {
    sessionRef.current += 1
    if (open) reset()
  }, [open])

  const close = () => {
    sessionRef.current += 1
    reset()
    onClose()
  }

  const onTitleChange = (nextTitle: string) => {
    setTitle(nextTitle)
    if (nextTitle !== title) {
      searchReqRef.current += 1
      setSearching(false)
      setCovers([])
    }
  }

  const findCovers = async () => {
    const session = sessionRef.current
    const queryTitle = title.trim()
    if (queryTitle.length < 2) {
      setNote(t('Enter a title first to search covers.'))
      setFailed(true)
      return
    }
    const searchReq = ++searchReqRef.current
    setSearching(true)
    try {
      const result = await searchArtwork(queryTitle)
      if (
        session !== sessionRef.current ||
        searchReq !== searchReqRef.current ||
        titleRef.current.trim() !== queryTitle
      ) {
        return
      }
      setCovers(result.candidates ?? [])
      setNote(result.candidates?.length ? '' : t('No matching covers found.'))
      setFailed(false)
    } catch (error) {
      if (
        session !== sessionRef.current ||
        searchReq !== searchReqRef.current ||
        titleRef.current.trim() !== queryTitle
      ) {
        return
      }
      setNote(errorMessage(error))
      setFailed(true)
    } finally {
      if (session === sessionRef.current && searchReq === searchReqRef.current) setSearching(false)
    }
  }

  const browse = async () => {
    const session = sessionRef.current
    try {
      const picked = await pickFile(t('All files (*)'))
      if (session !== sessionRef.current) return
      if (picked) setExecutable(picked)
    } catch (error) {
      if (session !== sessionRef.current) return
      setNote(errorMessage(error))
      setFailed(true)
    }
  }

  const refreshAfterAdd = async (session: number, cleanTitle: string) => {
    setAdding(true)
    try {
      await refreshLibrary()
      if (session !== sessionRef.current) return
      setAddedNeedsRefresh(false)
      pushNotice({ tone: 'alive', title: t('Added to library'), detail: cleanTitle })
      close()
    } catch (error) {
      if (session !== sessionRef.current) return
      setAddedNeedsRefresh(true)
      setNote(`${t('Game was added, but the catalogue could not refresh.')} ${errorMessage(error)}`)
      setFailed(true)
    } finally {
      if (session === sessionRef.current) setAdding(false)
    }
  }

  const submit = async () => {
    if (adding) return
    const session = sessionRef.current
    const cleanTitle = title.trim()
    if (addedNeedsRefresh) {
      await refreshAfterAdd(session, cleanTitle)
      return
    }
    const cleanExe = executable.trim()
    if (cleanTitle === '' || cleanExe === '') {
      setNote(t('A title and an absolute executable path are required.'))
      setFailed(true)
      return
    }
    setAdding(true)
    let added = false
    try {
      await rpc.call('game.add_local', {
        title: cleanTitle,
        executable: cleanExe,
        platform,
        artwork: cover.trim(),
      })
      added = true
    } catch (error) {
      if (session !== sessionRef.current) return
      setNote(errorMessage(error))
      setFailed(true)
    } finally {
      if (!added && session === sessionRef.current) setAdding(false)
    }
    if (!added || session !== sessionRef.current) return
    await refreshAfterAdd(session, cleanTitle)
  }

  return (
    <Dialog
      open={open}
      wide
      kicker={t('Local title')}
      title={t('Add a local game')}
      onClose={close}
      actions={
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--lithic-space-s3)',
            width: '100%',
          }}
        >
          <span
            className="l-type-caption"
            style={{ color: failed ? 'var(--lithic-jasper)' : 'var(--lithic-fg2)' }}
          >
            {note}
          </span>
          <div style={{ display: 'flex', gap: 'var(--lithic-space-s2)' }}>
            <Plaque kind="quiet" onClick={close}>
              {t('Cancel')}
            </Plaque>
            <Plaque kind="gold" busy={adding} onClick={() => void submit()}>
              {addedNeedsRefresh ? t('Retry refresh') : t('Add to library')}
            </Plaque>
          </div>
        </div>
      }
    >
      <div className={dialogLayoutStyles.draftColumns}>
        <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)', minWidth: 0 }}>
          <TextField
            label={t('Title')}
            value={title}
            onChange={onTitleChange}
            placeholder={t('Game name')}
            wide
          />

          <PathField
            label={t('Executable')}
            value={executable}
            onChange={setExecutable}
            onPick={browse}
            placeholder="/absolute/path/to/game"
            wide
          />

          <div style={{ display: 'grid', gap: '6px' }}>
            <span className="l-type-label" style={{ color: 'var(--lithic-fg2)' }}>
              {t('Runtime')}
            </span>
            <Segmented
              value={platform}
              options={[
                { value: 'linux', label: t('Linux (native)') },
                { value: 'windows', label: t('Windows (Wine/Proton)') },
              ]}
              onChange={setPlatform}
              ariaLabel={t('Runtime')}
            />
          </div>

          <div style={{ display: 'grid', gap: 'var(--lithic-space-s2)' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 'var(--lithic-space-s2)' }}>
              <TextField
                label={t('Cover artwork URL')}
                value={cover}
                onChange={setCover}
                placeholder={t('Enter a title and search covers')}
                wide
              />
              <Plaque kind="line" icon="search" busy={searching} onClick={() => void findCovers()}>
                {t('Search')}
              </Plaque>
            </div>

            {covers.length > 0 ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))',
                  gap: '8px',
                }}
              >
                {covers.slice(0, 12).map((candidate, index) => {
                  const selected = cover === candidate.url
                  const description =
                    candidate.label || candidate.description || candidate.title || candidate.name
                  const coverLabel = description
                    ? t('Select cover: {label}', { label: description })
                    : t('Select cover {n}', { n: index + 1 })
                  return (
                    <button
                      key={candidate.url}
                      type="button"
                      onClick={() => setCover(candidate.url)}
                      aria-label={coverLabel}
                      aria-pressed={selected}
                      className="l-cut l-rise-enter"
                      style={{
                        ['--l-cut' as string]: 'var(--lithic-cut-small)',
                        ['--l-fill' as string]: 'var(--lithic-stone3)',
                        ['--l-stroke' as string]: selected ? 'var(--lithic-gold)' : 'var(--lithic-vein)',
                        ['--l-stroke-width' as string]: selected ? '2px' : '1px',
                        padding: 2,
                        aspectRatio: '3 / 4',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        animationDelay: `${index * 24}ms`,
                        transform: selected ? 'scale(1.03)' : undefined,
                        transition: 'transform 180ms var(--lithic-motion-out-cubic)',
                      }}
                    >
                      <img
                        src={candidate.thumb || candidate.url}
                        alt=""
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>
        </div>

        <aside className={['l-cut', dialogLayoutStyles.draftAside].join(' ')}>
          <span className="l-type-mono l-spaced-caps" style={{ color: 'var(--lithic-gold-ink)' }}>
            {t('Card preview')}
          </span>
          <div
            className="l-cut"
            style={{
              ['--l-cut' as string]: 'var(--lithic-cut-small)',
              ['--l-fill' as string]: 'var(--lithic-stone2)',
              ['--l-stroke' as string]: 'var(--lithic-vein)',
              ['--l-stroke-width' as string]: '1px',
              aspectRatio: '3 / 4',
              maxInlineSize: '180px',
              overflow: 'hidden',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {cover ? (
              <img src={cover} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span className="l-type-title" style={{ color: 'var(--lithic-fg3)', padding: '12px', textAlign: 'center' }}>
                {title.trim() || t('Untitled')}
              </span>
            )}
          </div>
          <div style={{ display: 'grid', gap: '4px' }}>
            <strong className="l-type-title">{title.trim() || t('Untitled game')}</strong>
            <Claim tone="alive" mono>
              {platform === 'linux' ? t('Local · Linux') : t('Local · Proton/Wine')}
            </Claim>
          </div>
        </aside>
      </div>
    </Dialog>
  )
}
