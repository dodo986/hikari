import type { ConnectionState } from './types'

export interface AutoStartDeps {
  hasHost: () => boolean
  startDaemon: () => Promise<void>
  retry: () => void
}

/**
 * The window must never need a button press to reach its own daemon: when the
 * connection lands offline and the desktop host can start hikarid, try once
 * per offline episode and reconnect. A live connection re-arms the attempt, so
 * a daemon that dies later is started again; a failed attempt leaves the manual
 * button as the fallback. Returns the handler to call on every state change.
 */
export function createDaemonAutoStart(deps: AutoStartDeps): (connection: ConnectionState) => void {
  let tried = false
  return (connection) => {
    if (connection === 'live') {
      tried = false
      return
    }
    if (connection !== 'offline' || tried || !deps.hasHost()) return
    tried = true
    void deps
      .startDaemon()
      .then(() => deps.retry())
      .catch(() => {})
  }
}