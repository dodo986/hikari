import { describe, expect, it, vi } from 'vitest'
import { startOptiLink } from '../src/daemon/optiLink'

class FakeEvents {
  private handlers = new Map<string, Set<(params: unknown) => void>>()

  on(event: string, handler: (params: unknown) => void): () => void {
    const set = this.handlers.get(event) ?? new Set()
    set.add(handler)
    this.handlers.set(event, set)
    return () => {
      set.delete(handler)
    }
  }

  fire(event: string, params?: unknown): void {
    for (const handler of this.handlers.get(event) ?? []) handler(params)
  }
}

const key = { store: 'local', id: 'local-gta4' }

function handlers() {
  return {
    onProgress: vi.fn(),
    onFinished: vi.fn(),
    onChanged: vi.fn(),
  }
}

describe('an OptiScaler job the panel follows', () => {
  it('reports progress for its own game only', () => {
    const events = new FakeEvents()
    const h = handlers()
    const stop = startOptiLink(key, h, events)

    events.fire('opti.progress', { phase: 'downloading', percent: 5, done: false, store: 'local', id: 'other' })
    events.fire('opti.progress', { phase: 'downloading', percent: 5, done: false })
    expect(h.onProgress).not.toHaveBeenCalled()

    events.fire('opti.progress', { phase: 'downloading', percent: 5, done: false, ...key })
    expect(h.onProgress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'downloading', percent: 5 }))
    stop()
  })

  it('finishes on the done event and refreshes the badge on opti.changed', () => {
    // Regression: the panel refreshed right after the RPC, before the job had
    // written its manifest, and never learned the job had finished at all.
    const events = new FakeEvents()
    const h = handlers()
    const stop = startOptiLink(key, h, events)

    events.fire('opti.progress', { phase: 'configuring', percent: 100, done: true, ...key })
    expect(h.onFinished).toHaveBeenCalledWith({ ok: true })

    events.fire('opti.changed', { ...key, installed: true })
    expect(h.onChanged).toHaveBeenCalledTimes(1)
    stop()
  })

  it('surfaces the failure reason from the error event', () => {
    // Regression: a failed install only logged daemon-side; the panel sat on
    // "starting" with no error anywhere in the UI.
    const events = new FakeEvents()
    const h = handlers()
    const stop = startOptiLink(key, h, events)

    events.fire('opti.progress', {
      phase: 'error',
      done: true,
      error: 'github release v0.0.0-does-not-exist: status 404',
      ...key,
    })
    expect(h.onFinished).toHaveBeenCalledWith({
      ok: false,
      error: 'github release v0.0.0-does-not-exist: status 404',
    })
    stop()
  })

  it('ignores another game\'s change events', () => {
    const events = new FakeEvents()
    const h = handlers()
    const stop = startOptiLink(key, h, events)

    events.fire('opti.changed', { store: 'local', id: 'other', installed: true })
    expect(h.onChanged).not.toHaveBeenCalled()
    stop()
  })

  it('unsubscribes cleanly so a remount cannot stack handlers', () => {
    const events = new FakeEvents()
    const h = handlers()
    const stop = startOptiLink(key, h, events)
    stop()

    events.fire('opti.progress', { phase: 'configuring', done: true, ...key })
    events.fire('opti.changed', { ...key, installed: true })
    expect(h.onFinished).not.toHaveBeenCalled()
    expect(h.onChanged).not.toHaveBeenCalled()
  })
})