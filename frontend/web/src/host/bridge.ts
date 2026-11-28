import type { DesktopTheme, EndpointConfig, PaletteRoles } from '../daemon/types'

// What the window adds over a browser: native dialogs, the palette and starting
// the daemon.
export interface HikariHost {
  pickFile(label: string): Promise<string | null>
  pickFolder(label: string): Promise<string | null>
  openUrl(url: string): Promise<void>
  startDaemon(): Promise<void>
  openStyleSettings?: () => Promise<void>
}

declare global {
  interface Window {
    hikari?: HikariHost
  }
}

// Wails exposes Go methods as window.go.main.Host.<Method>, wrapped here.
interface WailsHostBinding {
  PickFile(label: string): Promise<string>
  PickFolder(label: string): Promise<string>
  OpenUrl(url: string): Promise<void>
  StartDaemon(): Promise<void>
  OpenStyleSettings?(): Promise<void>
  Daemon?(): Promise<EndpointConfig>
  DesktopTheme?(): Promise<DesktopTheme>
}

// The Wails runtime carries the event bus; EventsOn returns its unsubscribe.
interface WailsRuntime {
  EventsOn(name: string, callback: (payload: unknown) => void): () => void
}

declare global {
  interface Window {
    go?: { main?: { Host?: WailsHostBinding } }
    runtime?: WailsRuntime
  }
}

function bindings(): WailsHostBinding | undefined {
  return window.go?.main?.Host
}

function host(): HikariHost | undefined {
  if (window.hikari) return window.hikari
  const bound = bindings()
  if (!bound) return undefined
  window.hikari = {
    pickFile: (label) => bound.PickFile(label),
    pickFolder: (label) => bound.PickFolder(label),
    openUrl: (url) => bound.OpenUrl(url),
    startDaemon: () => bound.StartDaemon(),
    openStyleSettings: bound.OpenStyleSettings ? () => bound.OpenStyleSettings!() : undefined,
  }
  return window.hikari
}

export const hasHost = (): boolean => typeof host() !== 'undefined'

// A plain browser has no native dialog, so the path is typed instead.
function manualPath(label: string): string | null {
  const typed = window.prompt(label)
  return typed && typed.trim() !== '' ? typed.trim() : null
}

export async function pickFile(label: string): Promise<string | null> {
  const bound = host()
  return bound ? bound.pickFile(label) : manualPath(label)
}

export async function pickFolder(label: string): Promise<string | null> {
  const bound = host()
  return bound ? bound.pickFolder(label) : manualPath(label)
}

export async function openUrl(url: string): Promise<void> {
  const bound = host()
  if (bound) {
    await bound.openUrl(url)
    return
  }
  window.open(url, '_blank', 'noopener')
}

export async function startDaemon(): Promise<void> {
  const bound = host()
  if (!bound) throw new Error('starting hikarid needs the desktop window')
  await bound.startDaemon()
}

export function hasEndpointSource(): boolean {
  return typeof bindings()?.Daemon === 'function'
}

export async function liveEndpoint(): Promise<EndpointConfig> {
  const bound = bindings()
  if (!bound?.Daemon) throw new Error('the endpoint is not available in a browser')
  return bound.Daemon()
}

export async function liveDesktopTheme(): Promise<DesktopTheme | undefined> {
  const fn = bindings()?.DesktopTheme
  return typeof fn === 'function' ? fn() : undefined
}

export function hasStyleSettings(): boolean {
  return typeof host()?.openStyleSettings === 'function'
}

export async function openStyleSettings(): Promise<void> {
  const open = host()?.openStyleSettings
  if (!open) throw new Error('ryoku settings is not available in a browser')
  await open()
}

// Ryoku regenerates the palette and shell theme when desktop settings or
// wallpaper change; the host watches those files and pushes updates here.
export function onPalette(handler: (roles: PaletteRoles) => void): () => void {
  let stop: (() => void) | undefined
  let timer: number | undefined
  const attach = (tries: number): void => {
    const bus = window.runtime
    if (bus) {
      stop = bus.EventsOn('palette', (payload) => {
        if (payload) handler(payload as PaletteRoles)
      })
      return
    }
    if (tries > 0) timer = window.setTimeout(() => attach(tries - 1), 200)
  }
  attach(20)
  return () => {
    if (timer !== undefined) window.clearTimeout(timer)
    stop?.()
  }
}

export function onDesktopTheme(handler: (theme: DesktopTheme) => void): () => void {
  let stop: (() => void) | undefined
  let timer: number | undefined
  const attach = (tries: number): void => {
    const bus = window.runtime
    if (bus) {
      stop = bus.EventsOn('desktop', (payload) => {
        if (payload) handler(payload as DesktopTheme)
      })
      return
    }
    if (tries > 0) timer = window.setTimeout(() => attach(tries - 1), 200)
  }
  attach(20)
  return () => {
    if (timer !== undefined) window.clearTimeout(timer)
    stop?.()
  }
}
