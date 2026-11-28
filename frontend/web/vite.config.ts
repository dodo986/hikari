import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function readJsonObject(path: string): Record<string, unknown> | undefined {
  if (!path || !existsSync(path)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    return parsed as Record<string, unknown>
  } catch {
    return undefined
  }
}

function colorMap(obj: Record<string, unknown> | undefined): Record<string, string> | undefined {
  if (!obj) return undefined
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string' && value.startsWith('#')) out[key] = value
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function hexLuma(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return undefined
  const r = Number.parseInt(value.slice(1, 3), 16)
  const g = Number.parseInt(value.slice(3, 5), 16)
  const b = Number.parseInt(value.slice(5, 7), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

function readEdition(): string | undefined {
  if (!existsSync('/etc/os-release')) return undefined
  try {
    const text = readFileSync('/etc/os-release', 'utf8')
    let id = ''
    let idLike = ''
    for (const rawLine of text.split('\n')) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq < 0) continue
      const key = line.slice(0, eq).trim()
      const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '').toLowerCase()
      if (key === 'ID') id = val
      else if (key === 'ID_LIKE') idLike = val
    }
    for (const candidate of [id, ...idLike.split(/\s+/)]) {
      if (candidate === 'fedora' || candidate === 'nixos' || candidate === 'void') return candidate
    }
  } catch {
    return undefined
  }
  return undefined
}

function readDesktopTheme() {
  const configHome = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  const cacheHome = process.env.XDG_CACHE_HOME || join(homedir(), '.cache')
  const shell = readJsonObject(join(configHome, 'ryoku', 'shell.json'))
  const themeCfg = readJsonObject(join(configHome, 'ryoku', 'theme.json'))
  const matugen = readJsonObject(join(configHome, 'ryoku', 'matugen.json'))
  const wallpaper = colorMap(readJsonObject(join(cacheHome, 'ryoku', 'colors.json')))

  const look = (shell?.theme && typeof shell.theme === 'object' ? shell.theme : {}) as Record<string, unknown>
  const motion = (look.motion && typeof look.motion === 'object' ? look.motion : {}) as Record<string, unknown>

  const validDesign = (v: unknown) =>
    v === 'lithic' || v === 'material' || v === 'adwaita' || v === 'fluent' ? v : undefined
  const validMode = (v: unknown) =>
    v === 'dark' || v === 'light' || v === 'follow' ? v : undefined

  const design = validDesign(process.env.LITHIC_DESIGN) ?? validDesign(look.design) ?? 'lithic'
  const gloss = typeof shell?.showJapaneseGloss === 'boolean' ? shell.showJapaneseGloss : true
  const reduceMotion = Boolean(motion.reduce)

  let mode: 'dark' | 'light' | 'follow' = 'dark'
  let colours: 'ryoku' | 'wallpaper' = 'ryoku'
  let contrast: 'standard' | 'high' = 'standard'
  let tint: 'off' | 'low' | 'medium' = 'off'

  const forcedMode = validMode(process.env.LITHIC_MODE)
  if (forcedMode) {
    mode = forcedMode
    if (forcedMode === 'follow') colours = 'wallpaper'
  } else {
    const tone = matugen?.mode === 'dark' || matugen?.mode === 'light' ? matugen.mode : ''
    const luma = hexLuma(wallpaper?.surface)
    const light = tone === 'light' || (tone === '' && luma !== undefined && luma > 0.5)
    if (look.colours === 'wallpaper') {
      mode = 'follow'
      colours = 'wallpaper'
    } else if (light) {
      mode = 'light'
    }
  }
  contrast = look.contrast === 'high' ? 'high' : 'standard'
  tint = look.tint === 'low' || look.tint === 'medium' ? look.tint : 'off'

  let source: 'signature' | 'wallpaper' | 'scheme' | 'host' = 'signature'
  let palette: Record<string, string> | undefined

  const hostPalettePath = process.env.LITHIC_PALETTE_JSON
  if (hostPalettePath) {
    const hostObj = readJsonObject(hostPalettePath)
    const inner =
      hostObj?.themePalette && typeof hostObj.themePalette === 'object'
        ? (hostObj.themePalette as Record<string, unknown>)
        : hostObj
    const hostColors = colorMap(inner)
    if (hostColors) {
      palette = hostColors
      source = 'host'
    }
  }
  if (!palette) {
    const merged: Record<string, string> = {}
    const followWallpaper = typeof themeCfg?.followWallpaper === 'boolean' ? themeCfg.followWallpaper : true
    if (followWallpaper && wallpaper) {
      Object.assign(merged, wallpaper)
      source = 'wallpaper'
    }
    const named =
      shell?.themePalette && typeof shell.themePalette === 'object'
        ? colorMap(shell.themePalette as Record<string, unknown>)
        : undefined
    if (named) {
      Object.assign(merged, named)
      source = 'scheme'
    }
    if (Object.keys(merged).length > 0) palette = merged
  }

  return {
    design,
    colours,
    mode,
    contrast,
    tint,
    reduceMotion,
    gloss,
    edition: source === 'signature' ? readEdition() : undefined,
    source,
    palette: palette ?? null,
  }
}

// The dev server hands the page the same facts the Wails host injects in
// production: where the daemon listens and the active Ryoku desktop theme.
function daemonBridge(): Plugin {
  const runtimeDir = process.env.XDG_RUNTIME_DIR ?? ''
  const endpointFile = process.env.HIKARI_WS_FILE ?? join(runtimeDir, 'hikari', 'ws.json')

  return {
    name: 'hikari-daemon-bridge',
    configureServer(server) {
      server.middlewares.use('/__daemon.json', (_req, res) => {
        const endpoint = readJsonObject(endpointFile)
        res.setHeader('content-type', 'application/json')
        res.setHeader('cache-control', 'no-store')
        if (!endpoint) {
          res.statusCode = 503
          res.end(JSON.stringify({ error: 'hikarid is not running: ' + endpointFile + ' is missing' }))
          return
        }
        const desktop = readDesktopTheme()
        res.end(
          JSON.stringify({
            ...endpoint,
            palette: desktop.palette ?? null,
            desktop,
          }),
        )
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), daemonBridge()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  server: { port: 5173, strictPort: true, host: '127.0.0.1' },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
  },
  build: { outDir: 'dist', sourcemap: false, target: 'es2022' },
})
