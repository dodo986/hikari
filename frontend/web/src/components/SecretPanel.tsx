import { useEffect, useState } from 'react'
import { deleteSecret, secretStatus, setSecret } from '../daemon/api'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { Claim } from './lithic/Claim'
import { requestConfirm } from './lithic/confirmStore'
import { pushNotice } from './lithic/notices'
import { Plaque } from './lithic/Plaque'
import { Slab } from './lithic/Slab'
import { TextField } from './lithic/TextField'

const NAME = 'steamgriddb'

export function SecretPanel() {
  const t = useT()
  const [hasKey, setHasKey] = useState(false)
  const [backend, setBackend] = useState('')
  const [key, setKey] = useState('')
  const [error, setError] = useState('')

  const load = () => {
    void secretStatus()
      .then((result) => {
        const entry = result.secrets?.find((item) => item.name === NAME)
        setHasKey(Boolean(entry?.set))
        setBackend(entry?.backend ?? '')
        setError('')
      })
      .catch((err) => setError(errorMessage(err)))
  }

  useEffect(load, [])

  const save = async () => {
    if (key.trim() === '') return
    setError('')
    try {
      await setSecret(NAME, key.trim())
      setKey('')
      pushNotice({ tone: 'alive', title: t('Key stored in system keyring') })
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const forget = async () => {
    const ok = await requestConfirm({
      title: t('Forget SteamGridDB key?'),
      body: t('Remove the stored key from the system keyring?'),
      confirmLabel: t('Forget key'),
      danger: true,
    })
    if (!ok) return
    setError('')
    try {
      await deleteSecret(NAME)
      pushNotice({ tone: 'idle', title: t('Key removed from keyring') })
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Slab
      title={t('SteamGridDB key')}
      subtitle={t(
        'Fetches covers for games the stores ship without artwork. Stored in the system keyring and never read back to this window.',
      )}
      actions={<Claim tone={hasKey ? 'alive' : 'idle'}>{hasKey ? t('Key set') : t('No key')}</Claim>}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 'var(--lithic-space-s3)' }}>
        <TextField
          label={t('API key')}
          value={key}
          onChange={setKey}
          secret
          mono
          error={error || undefined}
          help={hasKey && backend ? `${t('Stored in')} ${backend}` : undefined}
          placeholder={hasKey ? t('Replace the stored key') : t('Paste your SteamGridDB key')}
        />
        <Plaque kind="tonal" size="small" disabled={key.trim() === ''} onClick={() => void save()}>
          {t('Store key')}
        </Plaque>
        {hasKey ? (
          <Plaque kind="dangerLine" size="small" onClick={() => void forget()}>
            {t('Forget')}
          </Plaque>
        ) : null}
      </div>
    </Slab>
  )
}
