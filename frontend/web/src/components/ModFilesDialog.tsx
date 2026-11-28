import { useEffect, useState } from 'react'
import { modsFiles } from '../daemon/mods'
import type { ModFile } from '../daemon/types'
import { useT } from '../i18n/t'
import { Dialog } from './lithic/Dialog'
import { Plaque } from './lithic/Plaque'
import { RowList, Tablet } from './lithic/Tablet'

export interface ModFilesDialogProps {
  open: boolean
  game: string
  modId: number
  modName: string
  busy: boolean
  onClose: () => void
  onInstall: (file: ModFile) => void
}

export function ModFilesDialog({
  open,
  game,
  modId,
  modName,
  busy,
  onClose,
  onInstall,
}: ModFilesDialogProps) {
  const t = useT()
  const [files, setFiles] = useState<ModFile[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [archived, setArchived] = useState(false)

  useEffect(() => {
    if (!open || !modId) return
    let cancelled = false
    setArchived(false)
    setFiles([])
    setError('')
    setLoading(true)
    void modsFiles(game, modId)
      .then((result) => {
        if (cancelled) return
        setFiles(result.files ?? [])
        if (result.error) setError(result.error)
      })
      .catch((failure: Error) => {
        if (cancelled) return
        setError(failure.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, game, modId])

  const hidden = files.filter((file) => file.category === 'ARCHIVED' || file.category === 'REMOVED')
  const shown = archived ? files : files.filter((file) => !hidden.includes(file))

  return (
    <Dialog
      open={open}
      wide
      kicker={t('Nexus files')}
      title={modName || t('Mod files')}
      onClose={onClose}
      actions={
        <>
          {hidden.length > 0 ? (
            <Plaque kind="quiet" onClick={() => setArchived((v) => !v)}>
              {archived ? t('Hide archived') : t('Show archived')}
            </Plaque>
          ) : null}
          <Plaque kind="line" onClick={onClose}>
            {t('Close')}
          </Plaque>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 'var(--lithic-space-s3)' }}>
        <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
          {t('Pick a file to download and install into this profile.')}
        </p>
        {loading ? (
          <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg3)' }}>
            {t('Fetching file list from Nexus...')}
          </p>
        ) : null}
        {error ? (
          <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-jasper)' }}>
            {error}
          </p>
        ) : null}
        {!loading && !error && files.length === 0 ? (
          <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg3)' }}>
            {t('Nexus lists no files for this mod.')}
          </p>
        ) : null}
        <RowList ariaLabel={t('Available mod files')}>
          {shown.map((file) => (
            <Tablet
              key={file.file_id}
              title={file.name}
              subtitle={[file.category, file.version, file.size, file.uploaded].filter(Boolean).join(' · ')}
              trailing={
                <Plaque
                  kind={file.primary ? 'gold' : 'line'}
                  size="small"
                  disabled={busy}
                  onClick={() => onInstall(file)}
                >
                  {t('Install')}
                </Plaque>
              }
            />
          ))}
        </RowList>
        {hidden.length > 0 && !archived ? (
          <p className="l-type-caption" style={{ margin: 0, color: 'var(--lithic-fg3)' }}>
            {`${hidden.length} ${t('archived builds hidden')}`}
          </p>
        ) : null}
      </div>
    </Dialog>
  )
}
