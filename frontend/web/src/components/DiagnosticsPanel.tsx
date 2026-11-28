import { useEffect, useState } from 'react'
import { report, tailLog } from '../daemon/api'
import { useDaemon } from '../daemon/store'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { middle } from '../lib/text'
import { pushNotice } from './lithic/notices'
import { Plaque } from './lithic/Plaque'
import { Slab } from './lithic/Slab'

export function DiagnosticsPanel() {
  const t = useT()
  const [lines, setLines] = useState<string[]>([])
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  const connection = useDaemon((state) => state.connection)

  const load = async () => {
    setError('')
    try {
      const result = await tailLog(200)
      setLines(result.lines ?? [])
      setPath(result.path ?? '')
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  useEffect(() => {
    if (connection !== 'live') return
    void load()
  }, [connection])

  const copy = async () => {
    try {
      const { text } = await report()
      await navigator.clipboard?.writeText(text)
      pushNotice({ tone: 'alive', title: t('Report copied to clipboard') })
    } catch (err) {
      pushNotice({
        tone: 'failed',
        title: t('No report available'),
        detail: err instanceof Error ? err.message : undefined,
      })
    }
  }

  return (
    <Slab
      title={t('Daemon log')}
      subtitle={t('Recent daemon log lines. Reports include versions and engine paths without credentials.')}
      actions={
        <>
          <Plaque kind="quiet" size="small" icon="refresh" onClick={() => void load()}>
            {t('Refresh')}
          </Plaque>
          <Plaque kind="line" size="small" icon="content_copy" onClick={() => void copy()}>
            {t('Copy report')}
          </Plaque>
        </>
      }
    >
      {path ? (
        <span className="l-type-mono" style={{ color: 'var(--lithic-fg3)' }} title={path}>
          {middle(path, 72)}
        </span>
      ) : null}
      {error ? (
        <p className="l-type-caption" style={{ margin: 0, color: 'var(--lithic-jasper)' }}>
          {error}
        </p>
      ) : null}
      <pre
        className="l-cut l-scroll l-type-mono"
        style={{
          ['--l-cut' as string]: 'var(--lithic-cut-small)',
          ['--l-fill' as string]: 'var(--lithic-stone1)',
          ['--l-stroke' as string]: 'var(--lithic-vein)',
          ['--l-stroke-width' as string]: '1px',
          margin: 0,
          padding: '14px',
          maxBlockSize: '260px',
          overflow: 'auto',
          color: 'var(--lithic-fg2)',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
        }}
      >
        {lines.join('\n') || t('No log lines yet.')}
      </pre>
    </Slab>
  )
}
