import { rpc } from './link'
import type { RpcClient } from './client'
import type { Key } from './api'
import type { OptiProgress } from './types'

export interface OptiJobEvents {
  onProgress: (progress: OptiProgress) => void
  onFinished: (result: { ok: boolean; error?: string }) => void
  onChanged: () => void
}

type OptiEvents = Pick<RpcClient, 'on'>

/**
 * Follows one game's OptiScaler job. The install RPC returns while the job is
 * still running, so the panel can only learn the outcome from opti.progress
 * (done, with phase "error" and the reason on failure) and the badge can only
 * refresh once opti.changed says the manifest is written. Events for other
 * games, and store-less download events, are ignored.
 *
 * The client is injectable so a test can drive the events without a socket.
 * Returns the unsubscribe, so a remount cannot stack a second handler set.
 */
export function startOptiLink(key: Key, events: OptiJobEvents, client: OptiEvents = rpc): () => void {
  const mine = (params: unknown): OptiProgress | null => {
    const p = (params ?? {}) as OptiProgress
    if (p.store !== key.store || p.id !== key.id) return null
    return p
  }
  const offs = [
    client.on('opti.progress', (params) => {
      const p = mine(params)
      if (!p) return
      if (p.done) {
        events.onFinished(p.phase === 'error' ? { ok: false, error: p.error } : { ok: true })
        return
      }
      events.onProgress(p)
    }),
    client.on('opti.changed', (params) => {
      if (mine(params)) events.onChanged()
    }),
  ]
  return () => offs.forEach((off) => off())
}