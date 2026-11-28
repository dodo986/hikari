import { modsCancel } from '../daemon/mods'
import { useDaemon } from '../daemon/store'
import { openUrl } from '../host/bridge'
import { useT } from '../i18n/t'
import { BladeProgress } from './lithic/Blade'
import { Claim } from './lithic/Claim'
import { Plaque } from './lithic/Plaque'
import { Slab } from './lithic/Slab'

export function JobPanel() {
  const t = useT()
  const job = useDaemon((state) => state.mods.job)
  const log = useDaemon((state) => state.mods.log)
  const authUrl = useDaemon((state) => state.mods.authUrl)

  const title = job ? `${job.phase} ${job.current}/${job.total}` : t('Working')
  const pct = job && job.total > 0 ? Math.min(100, (job.current / job.total) * 100) : null
  const last = log[log.length - 1] ?? ''

  return (
    <Slab
      tone="becoming"
      title={title}
      subtitle={job?.message ?? ''}
      actions={<Claim tone="becoming">{t('Active job')}</Claim>}
    >
      <BladeProgress value={pct} tone="becoming" label={title} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--lithic-space-s3)' }}>
        <span
          className="l-type-mono"
          style={{ color: 'var(--lithic-fg2)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          title={last}
        >
          {last}
        </span>
        <div style={{ display: 'flex', gap: 'var(--lithic-space-s2)' }}>
          {authUrl ? (
            <Plaque kind="tonal" size="small" icon="open_in_new" onClick={() => void openUrl(authUrl)}>
              {t('Open Nexus page')}
            </Plaque>
          ) : null}
          <Plaque kind="line" size="small" onClick={() => void modsCancel()}>
            {t('Cancel')}
          </Plaque>
        </div>
      </div>
    </Slab>
  )
}
