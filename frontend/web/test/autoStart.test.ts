import { describe, expect, it, vi } from 'vitest'
import { createDaemonAutoStart } from '../src/daemon/autoStart'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the window starting its own daemon', () => {
  it('starts hikarid and reconnects when offline, without a button', async () => {
    // Regression: a fresh AppImage install could land on the offline screen
    // and stay there until the user pressed "Start daemon".
    const startDaemon = vi.fn().mockResolvedValue(undefined)
    const retry = vi.fn()
    const autoStart = createDaemonAutoStart({ hasHost: () => true, startDaemon, retry })

    autoStart('offline')
    await flush()

    expect(startDaemon).toHaveBeenCalledTimes(1)
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('tries once per offline episode and re-arms after a live connection', async () => {
    const startDaemon = vi.fn().mockResolvedValue(undefined)
    const retry = vi.fn()
    const autoStart = createDaemonAutoStart({ hasHost: () => true, startDaemon, retry })

    autoStart('offline')
    autoStart('offline')
    await flush()
    expect(startDaemon).toHaveBeenCalledTimes(1)

    autoStart('live')
    autoStart('offline')
    await flush()
    expect(startDaemon).toHaveBeenCalledTimes(2)
  })

  it('leaves a browser alone: it cannot start a daemon', () => {
    const startDaemon = vi.fn().mockResolvedValue(undefined)
    const retry = vi.fn()
    const autoStart = createDaemonAutoStart({ hasHost: () => false, startDaemon, retry })

    autoStart('offline')
    expect(startDaemon).not.toHaveBeenCalled()
    expect(retry).not.toHaveBeenCalled()
  })

  it('does not retry-loop when the start itself fails', async () => {
    const startDaemon = vi.fn().mockRejectedValue(new Error('hikarid is not installed'))
    const retry = vi.fn()
    const autoStart = createDaemonAutoStart({ hasHost: () => true, startDaemon, retry })

    autoStart('offline')
    await flush()
    autoStart('offline')
    await flush()

    expect(startDaemon).toHaveBeenCalledTimes(1)
    expect(retry).not.toHaveBeenCalled()
  })

  it('ignores connecting and unauthorized states', () => {
    const startDaemon = vi.fn().mockResolvedValue(undefined)
    const retry = vi.fn()
    const autoStart = createDaemonAutoStart({ hasHost: () => true, startDaemon, retry })

    autoStart('connecting')
    autoStart('unauthorized')
    expect(startDaemon).not.toHaveBeenCalled()
  })
})