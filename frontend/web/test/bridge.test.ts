import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveEndpoint } from '../src/daemon/config'
import {
  hasEndpointSource,
  hasHost,
  hasStyleSettings,
  liveDesktopTheme,
  liveEndpoint,
  onDesktopTheme,
  onPalette,
  openStyleSettings,
  startDaemon,
} from '../src/host/bridge'

describe('the host bridge', () => {
  beforeEach(() => {
    vi.resetModules()
    delete window.hikari
    delete window.go
    delete window.runtime
    delete window.__HIKARI_DAEMON__
  })

  it('reports no host in a plain browser', () => {
    expect(hasHost()).toBe(false)
    expect(hasStyleSettings()).toBe(false)
  })

  it('uses the Wails binding when the window is native', async () => {
    const start = vi.fn(async () => {})
    const openStyle = vi.fn(async () => {})
    window.go = {
      main: {
        Host: {
          PickFile: async () => '',
          PickFolder: async () => '',
          OpenUrl: async () => {},
          StartDaemon: start,
          OpenStyleSettings: openStyle,
        },
      },
    }
    expect(hasHost()).toBe(true)
    expect(hasStyleSettings()).toBe(true)
    await startDaemon()
    await openStyleSettings()
    expect(start).toHaveBeenCalledOnce()
    expect(openStyle).toHaveBeenCalledOnce()
  })

  it('refuses to start a daemon or open desktop settings from a plain browser', async () => {
    await expect(startDaemon()).rejects.toThrow('desktop window')
    await expect(openStyleSettings()).rejects.toThrow('browser')
  })

  it('honors a custom host adapter for style settings', async () => {
    const openStyle = vi.fn(async () => {})
    window.hikari = {
      pickFile: async () => null,
      pickFolder: async () => null,
      openUrl: async () => {},
      startDaemon: async () => {},
      openStyleSettings: openStyle,
    }
    expect(hasStyleSettings()).toBe(true)
    await openStyleSettings()
    expect(openStyle).toHaveBeenCalledOnce()

    window.hikari = {
      pickFile: async () => null,
      pickFolder: async () => null,
      openUrl: async () => {},
      startDaemon: async () => {},
    }
    expect(hasStyleSettings()).toBe(false)
    await expect(openStyleSettings()).rejects.toThrow('browser')
  })

  it('asks the host for the endpoint that is live now', async () => {
    window.go = {
      main: {
        Host: {
          PickFile: async () => '',
          PickFolder: async () => '',
          OpenUrl: async () => {},
          StartDaemon: async () => {},
          Daemon: async () => ({ url: 'ws://127.0.0.1:1/rpc', token: 'fresh', pid: 7 }),
        },
      },
    }
    expect(hasEndpointSource()).toBe(true)
    await expect(liveEndpoint()).resolves.toMatchObject({ token: 'fresh' })
  })

  it('reads the live desktop theme and keeps injected desktop metadata with native Daemon()', async () => {
    const injectedDesktop = {
      design: 'material' as const,
      colours: 'wallpaper' as const,
      mode: 'follow' as const,
      contrast: 'standard' as const,
      tint: 'off' as const,
      reduceMotion: false,
      gloss: true,
      source: 'wallpaper' as const,
      palette: { surface: '#101418', primary: '#66aaff' },
    }
    window.__HIKARI_DAEMON__ = {
      url: 'ws://127.0.0.1:1/rpc',
      token: 'boot',
      pid: 7,
      desktop: injectedDesktop,
      palette: injectedDesktop.palette,
    }
    window.go = {
      main: {
        Host: {
          PickFile: async () => '',
          PickFolder: async () => '',
          OpenUrl: async () => {},
          StartDaemon: async () => {},
          Daemon: async () => ({ url: 'ws://127.0.0.1:2/rpc', token: 'fresh', pid: 9 }),
          DesktopTheme: async () => injectedDesktop,
        },
      },
    }

    await expect(liveDesktopTheme()).resolves.toEqual(injectedDesktop)
    await expect(resolveEndpoint()).resolves.toMatchObject({
      url: 'ws://127.0.0.1:2/rpc',
      token: 'fresh',
      desktop: injectedDesktop,
      palette: injectedDesktop.palette,
    })
  })

  it('has no endpoint source in a plain browser', () => {
    expect(hasEndpointSource()).toBe(false)
  })

  it('hands wallpaper palettes and desktop themes from runtime events', () => {
    const listeners: Record<string, (payload: unknown) => void> = {}
    window.runtime = {
      EventsOn: (name, callback) => {
        listeners[name] = callback
        return () => {}
      },
    }
    const seenPalette: unknown[] = []
    const seenDesktop: unknown[] = []
    onPalette((roles) => seenPalette.push(roles))
    onDesktopTheme((desktop) => seenDesktop.push(desktop))

    listeners.palette?.({ primary: '#ff0000' })
    listeners.desktop?.({ design: 'material', mode: 'light' })

    expect(seenPalette).toEqual([{ primary: '#ff0000' }])
    expect(seenDesktop).toEqual([{ design: 'material', mode: 'light' }])
  })
})
