import './theme/global.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadEndpoint } from './daemon/endpoint'
import { liveDesktopTheme, onDesktopTheme, onPalette } from './host/bridge'
import { applyDesktopTheme, applyPalette, initThemeRuntime } from './theme/palette'

// A right to left build is one variable: the host passes the direction in.
const hostDir = (window as unknown as { __HIKARI_DIR__?: string }).__HIKARI_DIR__
if (hostDir === 'rtl' || hostDir === 'ltr') document.documentElement.dir = hostDir

const root = document.getElementById('root')
if (!root) throw new Error('the page has no #root element')

initThemeRuntime()

const injectedDesktop = window.__HIKARI_DAEMON__?.desktop
const injectedPalette = window.__HIKARI_DAEMON__?.palette
if (injectedDesktop) {
  applyDesktopTheme(injectedDesktop)
} else if (injectedPalette) {
  applyPalette(injectedPalette)
}

// Wallpaper and desktop theme changes recolour the open window instead of needing a restart.
onDesktopTheme(applyDesktopTheme)
onPalette(applyPalette)

let liveApplied = false

void liveDesktopTheme()
  .then((desktop) => {
    if (!desktop) return
    liveApplied = true
    applyDesktopTheme(desktop)
  })
  .catch(() => {})

// The theme and palette have to be on the first paint; a missing daemon is not fatal.
void loadEndpoint()
  .then((endpoint) => {
    if (liveApplied) return
    if (endpoint.desktop) {
      applyDesktopTheme(endpoint.desktop)
    } else if (endpoint.palette) {
      applyPalette(endpoint.palette)
    }
  })
  .catch(() => {})
  .finally(() => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
