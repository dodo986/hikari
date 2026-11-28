import { beforeEach, describe, expect, it } from 'vitest'
import { applyDesktopTheme, contrastRatio, useTheme } from '../src/theme/palette'

describe('Lithic palette & desktop theme engine', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    document.documentElement.removeAttribute('data-l-design')
    document.documentElement.removeAttribute('data-l-mode')
    document.documentElement.removeAttribute('data-l-reduce')
    document.documentElement.removeAttribute('data-l-contrast')
  })

  it('applies signature dark Lithic roles by default', () => {
    applyDesktopTheme({
      design: 'lithic',
      colours: 'ryoku',
      mode: 'dark',
      contrast: 'standard',
      tint: 'off',
      reduceMotion: false,
      gloss: true,
    })

    const state = useTheme.getState()
    expect(state.design).toBe('lithic')
    expect(state.roles.dark).toBe(true)
    expect(state.roles.gold).toBe('rgb(206 94 50)')
    expect(document.documentElement.getAttribute('data-l-design')).toBe('lithic')
    expect(document.documentElement.getAttribute('data-l-mode')).toBe('dark')
    expect(document.documentElement.hasAttribute('data-l-reduce')).toBe(false)
  })

  it('dyes neutral ladder via OKLCH when following wallpaper in Lithic', () => {
    applyDesktopTheme({
      design: 'lithic',
      colours: 'wallpaper',
      mode: 'follow',
      contrast: 'standard',
      tint: 'medium',
      reduceMotion: true,
      gloss: false,
      source: 'wallpaper',
      palette: {
        surface: '#11161d',
        surfaceContainerLow: '#182029',
        surfaceContainer: '#1e2733',
        onSurface: '#e2ebf5',
        onSurfaceVariant: '#9fb0c2',
        primary: '#4da3ff',
        onPrimary: '#001c38',
        secondaryContainer: '#264466',
        onSecondaryContainer: '#d0e4ff',
        error: '#ff5c72',
        scrim: '#000000',
      },
    })

    const state = useTheme.getState()
    expect(state.source).toBe('wallpaper')
    expect(state.gloss).toBe(false)
    expect(state.reduceMotion).toBe(true)
    expect(state.roles.gold).not.toBe('rgb(206 94 50)')
    expect(document.documentElement.hasAttribute('data-l-reduce')).toBe(true)
  })

  it('preserves direct Material surface/fg in standard contrast and derives onSel when onPrimary is omitted', () => {
    applyDesktopTheme({
      design: 'material',
      colours: 'wallpaper',
      mode: 'follow',
      contrast: 'standard',
      tint: 'off',
      reduceMotion: false,
      gloss: true,
      palette: {
        surface: '#f8fafc',
        surfaceContainerLow: '#eef2f6',
        surfaceContainer: '#e2e8f0',
        onSurface: '#0f172a',
        primary: '#1d4ed8',
        tertiary: '#b45309',
        onTertiary: '#ffffff',
        secondaryContainer: '#dbeafe',
        onSecondaryContainer: '#1e3a8a',
      },
    })

    const state = useTheme.getState()
    expect(state.design).toBe('material')
    expect(state.roles.dark).toBe(false)
    expect(state.roles.ground).toBe('rgb(248 250 252)')
    expect(state.roles.fg).toBe('rgb(15 23 42)')
    expect(state.roles.sel).toBe('rgb(29 78 216)')
    expect(state.roles.onSel).toBe('rgb(255 255 255)')
    expect(state.roles.gold).toBe('rgb(180 83 9)')
    expect(state.planes.side).toBe('rgb(248 250 252)')
    expect(state.planes.pane).toBe('rgb(238 242 246)')
    expect(document.documentElement.getAttribute('data-l-palette')).toBe('wallpaper')
  })

  it('boosts mapped ground and fg as a pair in high contrast Material mode', () => {
    applyDesktopTheme({
      design: 'material',
      colours: 'wallpaper',
      mode: 'follow',
      contrast: 'high',
      tint: 'off',
      reduceMotion: false,
      gloss: true,
      palette: {
        surface: '#334155',
        surfaceContainerLow: '#1e293b',
        onSurface: '#cbd5e1',
        primary: '#93c5fd',
        onPrimary: '#0f172a',
      },
    })

    const state = useTheme.getState()
    expect(state.contrast).toBe('high')
    expect(state.roles.ground).not.toBe('rgb(51 65 85)')
    expect(state.roles.fg).not.toBe('rgb(203 213 225)')
    expect(contrastRatio(state.roles.ground, state.roles.fg)).toBeGreaterThanOrEqual(7)
    expect(state.roles.onSel).toBe('rgb(15 23 42)')
  })
})
