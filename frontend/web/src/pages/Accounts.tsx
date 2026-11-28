import { useEffect, useState } from 'react'
import { autoLogin, beginLogin, completeLogin, logout } from '../daemon/api'
import { refreshAuth } from '../daemon/link'
import { modsLogout } from '../daemon/mods'
import { refreshModsAccount } from '../daemon/modsLink'
import { useDaemon } from '../daemon/store'
import { openUrl } from '../host/bridge'
import { useT } from '../i18n/t'
import { errorMessage } from '../lib/errors'
import { href } from '../router'
import { PAGE_SPECS } from '../theme/registry'
import { StoreIcon } from '../components/StoreIcon'
import { Claim } from '../components/lithic/Claim'
import { pushNotice } from '../components/lithic/notices'
import { Plaque } from '../components/lithic/Plaque'
import { Section } from '../components/lithic/Section'
import { Slab } from '../components/lithic/Slab'
import { TextField } from '../components/lithic/TextField'
import { SheetPage } from '../components/sheet/SheetPage'

const STORES = ['epic', 'gog', 'amazon'] as const
type Store = (typeof STORES)[number]

const STORE_NAMES: Record<Store, string> = {
  epic: 'Epic Games',
  gog: 'GOG',
  amazon: 'Amazon Games',
}

interface Flow {
  url?: string
  hint?: string
}

export function Accounts() {
  const t = useT()
  const auth = useDaemon((s) => s.auth)
  const nexus = useDaemon((s) => s.mods.account)
  const setMods = useDaemon((s) => s.setMods)

  const [flows, setFlows] = useState<Partial<Record<Store, Flow>>>({})
  const [busy, setBusy] = useState<Partial<Record<Store, boolean>>>({})
  const [codes, setCodes] = useState<Partial<Record<Store, string>>>({})

  useEffect(() => {
    void refreshAuth().catch(() => {})
    void refreshModsAccount()
  }, [])

  const login = async (store: Store) => {
    if (busy[store]) return
    setBusy((c) => ({ ...c, [store]: true }))
    try {
      await autoLogin(store)
      await refreshAuth()
      pushNotice({ tone: 'alive', title: `${t('Signed in to')} ${STORE_NAMES[store]}` })
      return
    } catch {
      // Automatic Chromium login unavailable; fall back to manual code URL flow.
    } finally {
      setBusy((c) => ({ ...c, [store]: false }))
    }

    try {
      const started = await beginLogin(store)
      if (started.state !== 'pending') return
      setFlows((c) => ({ ...c, [store]: { url: started.url, hint: started.hint } }))
      if (started.url) void openUrl(started.url)
      pushNotice({ tone: 'attention', title: t('Finish in your browser, then paste the code') })
    } catch (error) {
      pushNotice({ tone: 'failed', title: STORE_NAMES[store], detail: errorMessage(error) })
    }
  }

  const finish = async (store: Store) => {
    const code = (codes[store] ?? '').trim()
    if (!code) {
      pushNotice({ tone: 'failed', title: t('Paste the authorization code first') })
      return
    }
    setBusy((c) => ({ ...c, [store]: true }))
    try {
      await completeLogin(store, code)
      setFlows((c) => ({ ...c, [store]: undefined }))
      setCodes((c) => ({ ...c, [store]: '' }))
      await refreshAuth()
      pushNotice({ tone: 'alive', title: `${t('Signed in to')} ${STORE_NAMES[store]}` })
    } catch (error) {
      pushNotice({ tone: 'failed', title: STORE_NAMES[store], detail: errorMessage(error) })
    } finally {
      setBusy((c) => ({ ...c, [store]: false }))
    }
  }

  const signOut = async (store: Store) => {
    setBusy((c) => ({ ...c, [store]: true }))
    try {
      await logout(store)
      await refreshAuth()
      pushNotice({ tone: 'idle', title: `${t('Signed out of')} ${STORE_NAMES[store]}` })
    } catch (error) {
      pushNotice({ tone: 'failed', title: STORE_NAMES[store], detail: errorMessage(error) })
    } finally {
      setBusy((c) => ({ ...c, [store]: false }))
    }
  }

  const linkedCount = STORES.filter((s) => auth[s]?.logged_in).length

  return (
    <SheetPage
      spec={PAGE_SPECS.accounts}
      badge={
        <Claim tone={linkedCount > 0 ? 'alive' : 'attention'} mono>
          {`${linkedCount} / ${STORES.length} ${t('connected')}`}
        </Claim>
      }
    >
      <Section
        index="01"
        kicker={t('Storefront sessions')}
        title={t('Store accounts')}
        summary={t('Hikari keeps engine sessions isolated inside its own runtime configuration.')}
      >
        <div style={{ display: 'grid', gap: 'var(--lithic-space-s3)' }}>
          {STORES.map((store) => {
            const st = auth[store] ?? { logged_in: false }
            const flow = flows[store]
            return (
              <Slab
                key={store}
                tone={st.logged_in ? 'alive' : flow ? 'attention' : undefined}
                title={STORE_NAMES[store]}
                subtitle={
                  st.logged_in
                    ? st.user || st.user_id || t('Session active')
                    : busy[store]
                      ? t('Waiting for login window...')
                      : t('Not signed in')
                }
                actions={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
                    <StoreIcon store={store} size={18} />
                    <Claim tone={st.logged_in ? 'alive' : 'idle'}>
                      {st.logged_in ? t('Connected') : t('Signed out')}
                    </Claim>
                    {st.logged_in ? (
                      <Plaque kind="line" size="small" busy={busy[store]} onClick={() => void signOut(store)}>
                        {t('Log out')}
                      </Plaque>
                    ) : !flow ? (
                      <Plaque kind="gold" size="small" busy={busy[store]} onClick={() => void login(store)}>
                        {t('Log in')}
                      </Plaque>
                    ) : null}
                  </div>
                }
              >
                {flow ? (
                  <div style={{ display: 'grid', gap: 'var(--lithic-space-s3)' }}>
                    <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
                      {[t('Complete authentication in your browser, then paste the returned code.'), flow.hint]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 'var(--lithic-space-s2)' }}>
                      <TextField
                        label={t('Authorization code')}
                        value={codes[store] ?? ''}
                        onChange={(v) => setCodes((c) => ({ ...c, [store]: v }))}
                        placeholder={t('Paste code')}
                        mono
                      />
                      <Plaque kind="gold" size="small" busy={busy[store]} onClick={() => void finish(store)}>
                        {t('Complete')}
                      </Plaque>
                      {flow.url ? (
                        <Plaque kind="line" size="small" icon="open_in_new" onClick={() => void openUrl(flow.url!)}>
                          {t('Open browser')}
                        </Plaque>
                      ) : null}
                      <Plaque
                        kind="quiet"
                        size="small"
                        onClick={() => setFlows((c) => ({ ...c, [store]: undefined }))}
                      >
                        {t('Cancel')}
                      </Plaque>
                    </div>
                  </div>
                ) : null}
              </Slab>
            )
          })}
        </div>
      </Section>

      <Section
        index="02"
        kicker={t('Modding registry')}
        title={t('Nexus Mods')}
        summary={t('Used by the Mod Manager to browse catalogues, read requirements and download archives.')}
      >
        <Slab
          tone={nexus?.stored ? 'alive' : undefined}
          title={t('Nexus session')}
          subtitle={
            nexus?.stored
              ? [nexus.user ? `${t('Signed in as')} ${nexus.user}` : t('Stored locally'), nexus.premium ? t('Premium') : t('Free tier')].join(' · ')
              : t('Manage Nexus sign-in or personal API keys from the Mods workspace.')
          }
          actions={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s2)' }}>
              <Claim tone={nexus?.stored ? 'alive' : 'idle'}>
                {nexus?.stored ? t('Connected') : t('Not linked')}
              </Claim>
              {nexus?.stored ? (
                <Plaque
                  kind="line"
                  size="small"
                  onClick={() =>
                    void modsLogout()
                      .then(() => {
                        setMods({ account: { stored: false, premium: false } })
                        pushNotice({ tone: 'idle', title: t('Signed out of Nexus') })
                      })
                      .catch((error) =>
                        pushNotice({
                          tone: 'failed',
                          title: t('Sign out failed'),
                          detail: errorMessage(error),
                        }),
                      )
                  }
                >
                  {t('Sign out')}
                </Plaque>
              ) : null}
              <Plaque kind="tonal" size="small" href={href({ page: 'mods' })}>
                {t('Open Mods')}
              </Plaque>
            </div>
          }
        />
      </Section>

      <p className="l-type-caption" style={{ margin: 0, color: 'var(--lithic-fg3)', maxInlineSize: '720px' }}>
        {t(
          'Automatic login uses a private Chromium window and captures only the authorization code from the final redirect URL. Without Chromium, Hikari opens your default browser.',
        )}
      </p>
    </SheetPage>
  )
}
