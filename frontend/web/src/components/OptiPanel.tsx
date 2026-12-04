import { useEffect, useRef, useState } from 'react'
import { optiDetect, optiInstall, optiRemove, optiReleases, type Key } from '../daemon/api'
import { startOptiLink } from '../daemon/optiLink'
import type { OptiStatus } from '../daemon/types'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { Claim } from './lithic/Claim'
import { requestConfirm } from './lithic/confirmStore'
import { Disclosure } from './lithic/Disclosure'
import { pushNotice } from './lithic/notices'
import { Picker } from './lithic/Picker'
import { Plaque } from './lithic/Plaque'
import { Segmented } from './lithic/Segmented'
import { Slab } from './lithic/Slab'
import { TextField } from './lithic/TextField'
import { Toggle } from './lithic/Toggle'

export interface OptiPanelProps {
  gameKey_: Key
  status: OptiStatus | null
  installed: boolean
  hasPrimaryGold?: boolean
  onNote: (note: string) => void
  onFailed: (message: string) => void
  onChanged: () => void
}

const HOOKS = ['dxgi.dll', 'winmm.dll', 'version.dll', 'd3d12.dll']
const UPSCALERS = ['auto', 'fsr', 'xess', 'dlss'] as const

export function OptiPanel({
  gameKey_,
  status,
  installed,
  hasPrimaryGold = true,
  onNote,
  onFailed,
  onChanged,
}: OptiPanelProps) {
  const t = useT()
  const [gpu, setGpu] = useState('')
  const [latest, setLatest] = useState('')
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState('')
  const [percent, setPercent] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [tag, setTag] = useState('')
  const [hook, setHook] = useState(HOOKS[0]!)
  const [upscaler, setUpscaler] = useState<string>('auto')
  const [framegen, setFramegen] = useState(false)

  useEffect(() => {
    void optiDetect()
      .then((result) => setGpu(result.gpus?.[0]?.name ?? ''))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!open || latest) return
    void optiReleases()
      .then((result) => setLatest(result.releases?.[0]?.tag ?? ''))
      .catch(() => {})
  }, [open, latest])

  // The install RPC returns before the job finishes: the outcome arrives as
  // opti.progress (done) and the badge refresh as opti.changed. Without this
  // the panel sat on "starting" and failures only reached the daemon log.
  // The callbacks are read through a ref: the page passes fresh closures on
  // every render, and the subscription must not churn with them.
  const callbacks = useRef({ onNote, onFailed, onChanged, t })
  callbacks.current = { onNote, onFailed, onChanged, t }
  useEffect(() => {
    return startOptiLink(gameKey_, {
      onProgress: (progress) => {
        setPhase(progress.phase)
        setPercent(progress.percent != null ? Math.round(progress.percent) : null)
      },
      onFinished: (result) => {
        setPhase('')
        setPercent(null)
        const cb = callbacks.current
        if (result.ok) {
          pushNotice({ tone: 'alive', title: cb.t('OptiScaler installed') })
          cb.onNote('')
          cb.onChanged()
        } else {
          cb.onFailed(result.error || cb.t('OptiScaler install failed'))
        }
      },
      onChanged: () => callbacks.current.onChanged(),
    })
  }, [gameKey_.store, gameKey_.id])

  const install = async (advanced: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      await optiInstall(
        gameKey_,
        advanced
          ? {
              tag: tag.trim() || latest,
              injection: hook,
              upscaler: upscaler === 'auto' ? '' : upscaler,
              framegen,
              fg_input: framegen ? 'fsrfg' : '',
            }
          : {},
      )
      setPhase('starting')
      setPercent(null)
      pushNotice({ tone: 'becoming', title: t('OptiScaler installing') })
      onNote(t('OptiScaler installing'))
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    const ok = await requestConfirm({
      title: t('Remove OptiScaler?'),
      body: t('OptiScaler files in the game directory will be removed.'),
      confirmLabel: t('Remove OptiScaler'),
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await optiRemove(gameKey_)
      pushNotice({ tone: 'idle', title: t('OptiScaler removed') })
      onNote('')
      onChanged()
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const on = status?.installed ?? false

  return (
    <Slab
      title={t('OptiScaler')}
      subtitle={t('Clean-room upscaling and frame generation, placed beside the game executable.')}
      actions={
        <Claim tone={on ? 'alive' : 'idle'}>
          {on ? t('Installed') : t('Not installed')}
        </Claim>
      }
    >
      <div style={{ display: 'grid', gap: 'var(--lithic-space-s3)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
          {status?.version ? <Claim mono>{status.version}</Claim> : null}
          {status?.injection_dll ? <Claim mono>{status.injection_dll}</Claim> : null}
          {gpu ? (
            <span className="l-type-caption" style={{ color: 'var(--lithic-fg3)' }}>
              {`${t('Detected GPU')}: ${gpu}`}
            </span>
          ) : null}
        </div>

        {status?.launch_options ? (
          <div
            className="l-cut"
            style={{
              ['--l-cut' as string]: 'var(--lithic-cut-small)',
              ['--l-fill' as string]: 'var(--lithic-stone1)',
              ['--l-stroke' as string]: 'var(--lithic-vein)',
              ['--l-stroke-width' as string]: '1px',
              padding: '10px 12px',
            }}
          >
            <p className="l-type-caption" style={{ margin: '0 0 4px', color: 'var(--lithic-fg2)' }}>
              {t("Set this in Steam's launch options for this game:")}
            </p>
            <code className="l-type-mono">{status.launch_options}</code>
          </div>
        ) : null}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
          {on ? (
            <Plaque kind="dangerLine" size="small" icon="delete" busy={busy} onClick={() => void remove()}>
              {t('Remove OptiScaler')}
            </Plaque>
          ) : (
            <Plaque
              kind={hasPrimaryGold ? 'tonal' : 'gold'}
              size="small"
              icon="auto_fix_high"
              disabled={!installed}
              busy={busy}
              onClick={() => void install(false)}
            >
              {t('Enable OptiScaler')}
            </Plaque>
          )}
          {phase ? (
            <span className="l-type-mono" style={{ color: 'var(--lithic-fg3)' }}>
              {percent != null ? `${t(phase)} ${percent}%` : t(phase)}
            </span>
          ) : null}
        </div>

        <Disclosure
          label={t('Custom installation options')}
          open={open}
          onOpenChange={setOpen}
        >
          <TextField
            label={t('Version tag')}
            value={tag}
            onChange={setTag}
            placeholder={latest || 'latest'}
            mono
          />
          <div style={{ display: 'grid', gap: '6px' }}>
            <span className="l-type-label" style={{ color: 'var(--lithic-fg2)' }}>
              {t('Injection DLL')}
            </span>
            <Picker
              value={hook}
              options={HOOKS.map((name) => ({ value: name, label: name }))}
              onChange={setHook}
              ariaLabel={t('Injection DLL')}
            />
          </div>
          <div style={{ display: 'grid', gap: '6px' }}>
            <span className="l-type-label" style={{ color: 'var(--lithic-fg2)' }}>
              {t('Preferred upscaler')}
            </span>
            <Segmented
              value={upscaler}
              options={UPSCALERS.map((name) => ({ value: name, label: name.toUpperCase() }))}
              onChange={setUpscaler}
              ariaLabel={t('Preferred upscaler')}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s3)' }}>
            <Toggle checked={framegen} onChange={setFramegen} label={t('Frame generation')} />
            <span className="l-type-body">{t('Frame generation (fsrfg)')}</span>
          </div>
          <div>
            <Plaque
              kind="line"
              size="small"
              disabled={!installed}
              busy={busy}
              onClick={() => void install(true)}
            >
              {t('Install with these options')}
            </Plaque>
          </div>
        </Disclosure>
      </div>
    </Slab>
  )
}
