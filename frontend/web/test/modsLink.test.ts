import { beforeEach, describe, expect, it } from 'vitest'
import { startModsLink } from '../src/daemon/modsLink'
import { useDaemon } from '../src/daemon/store'

class FakeEvents {
  private handlers = new Map<string, (params: unknown) => void>()

  on(event: string, handler: (params: unknown) => void): () => void {
    this.handlers.set(event, handler)
    return () => {
      this.handlers.delete(event)
    }
  }

  fire(event: string, params?: unknown): void {
    this.handlers.get(event)?.(params)
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const resetMods = () =>
  useDaemon.setState({
    mods: {
      status: null,
      games: [],
      account: null,
      job: null,
      log: [],
      authUrl: '',
      error: '',
      revision: 0,
    },
  })

beforeEach(resetMods)

describe('a finished mods job', () => {
  it('marks the profile stale, so the installed list refetches', async () => {
    // The page reads mods.installed once on mount. A job that finished after
    // that used to leave "No mods in this profile" on screen until the page was
    // left and opened again; the bump is what makes it refetch in place.
    const events = new FakeEvents()
    const stop = startModsLink(events)

    events.fire('mods.done', { job: 'install', game: 'cyberpunk2077', ok: true, mod: 'Redscript' })

    expect(useDaemon.getState().mods.revision).toBe(1)
    expect(useDaemon.getState().mods.job).toBeNull()
    stop()
    await flush()
  })

  it('bumps again for every later job', async () => {
    const events = new FakeEvents()
    const stop = startModsLink(events)

    events.fire('mods.done', { job: 'install', game: 'cyberpunk2077', ok: true, mod: 'A' })
    events.fire('mods.done', { job: 'remove', game: 'cyberpunk2077', ok: true, mod: 'B' })

    expect(useDaemon.getState().mods.revision).toBe(2)
    stop()
    await flush()
  })

  it('keeps a failed job\'s error and does not mark the list stale', () => {
    const events = new FakeEvents()
    const stop = startModsLink(events)

    events.fire('mods.done', {
      job: 'install',
      game: 'cyberpunk2077',
      ok: false,
      error: 'the archive holds no mod',
    })

    expect(useDaemon.getState().mods.revision).toBe(0)
    expect(useDaemon.getState().mods.error).toBe('the archive holds no mod')
    stop()
  })
})