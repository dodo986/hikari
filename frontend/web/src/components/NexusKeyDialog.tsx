import { useState } from 'react'
import { modsNexus } from '../daemon/mods'
import { refreshModsAccount } from '../daemon/modsLink'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { Dialog } from './lithic/Dialog'
import { Plaque } from './lithic/Plaque'
import { TextField } from './lithic/TextField'

export interface NexusKeyDialogProps {
  open: boolean
  onClose: () => void
  onStored: () => void
  onFailed: (message: string) => void
}

export function NexusKeyDialog({ open, onClose, onStored, onFailed }: NexusKeyDialogProps) {
  const t = useT()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (key.trim().length < 9 || busy) return
    setBusy(true)
    try {
      await modsNexus(key.trim())
      setKey('')
      onClose()
      await refreshModsAccount()
      onStored()
    } catch (error) {
      onFailed(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      kicker={t('Nexus Mods')}
      title={t('Nexus API key')}
      onClose={onClose}
      actions={
        <>
          <Plaque kind="quiet" onClick={onClose}>
            {t('Cancel')}
          </Plaque>
          <Plaque kind="gold" busy={busy} disabled={key.trim().length < 9} onClick={() => void save()}>
            {t('Store key')}
          </Plaque>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 'var(--lithic-space-s4)' }}>
        <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
          {t('Copy your personal API key from nexusmods.com under Account settings. Hikari stores it locally.')}
        </p>
        <TextField
          label={t('Nexus API key')}
          secret
          mono
          wide
          value={key}
          onChange={setKey}
          placeholder={t('Paste key')}
        />
      </div>
    </Dialog>
  )
}
