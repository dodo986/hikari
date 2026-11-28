import { create } from 'zustand'
import type {
  ContrastLevel,
  DesignStyle,
  DesktopTheme,
  PaletteRoles,
  ThemeMode,
  TintLevel,
} from '../daemon/types'
import { LITHIC_TOKENS } from './tokens'

export type MineralTone = 'idle' | 'alive' | 'becoming' | 'attention' | 'paused' | 'failed'

export interface RGBA {
  r: number
  g: number
  b: number
  a: number
}

export interface LithicRoles {
  ground: string
  stone1: string
  stone2: string
  stone3: string
  stone4: string
  slab: string
  field: string
  vein: string
  edge: string
  fg: string
  fg2: string
  fg3: string
  sel: string
  onSel: string
  onSel2: string
  container: string
  containerInk: string
  gold: string
  onGold: string
  goldInk: string
  jade: string
  lapis: string
  amber: string
  jasper: string
  jasperInk: string
  scrim: string
  dark: boolean
  mineralFields: {
    alive: string
    becoming: string
    attention: string
    failed: string
  }
}

export interface StylePlanes {
  side: string
  pane: string
  paneStroke: string
  card: string
  cardStroke: string
}

export interface StyleProfile {
  round: boolean
  scale: number
  pill: number
  max: number
  desktopPalette: boolean
}

const STYLE_PROFILES: Record<DesignStyle, StyleProfile> = {
  lithic: { round: false, scale: 1, pill: 0, max: 16, desktopPalette: false },
  material: { round: true, scale: 2.6, pill: 56, max: 28, desktopPalette: true },
  adwaita: { round: true, scale: 1.6, pill: 26, max: 14, desktopPalette: true },
  fluent: { round: true, scale: 0.75, pill: 22, max: 8, desktopPalette: true },
}

const BLACK: RGBA = { r: 0, g: 0, b: 0, a: 255 }
const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 255 }

function parseColor(value: string): RGBA | null {
  const rgb = value.match(/^rgb\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*\)$/i)
  if (rgb) {
    return {
      r: Math.round(Number(rgb[1])),
      g: Math.round(Number(rgb[2])),
      b: Math.round(Number(rgb[3])),
      a: rgb[4] === undefined ? 255 : Math.round(Number(rgb[4]) * 255),
    }
  }
  if (!/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return null
  const digits = value.slice(1)
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
    a: digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) : 255,
  }
}

function toCSS(color: RGBA): string {
  const alpha = Math.min(Math.max(color.a, 0), 255) / 255
  return alpha === 1
    ? `rgb(${color.r} ${color.g} ${color.b})`
    : `rgb(${color.r} ${color.g} ${color.b} / ${alpha.toFixed(3)})`
}

function mixColor(from: RGBA, to: RGBA, amount: number): RGBA {
  return {
    r: Math.round(from.r + (to.r - from.r) * amount),
    g: Math.round(from.g + (to.g - from.g) * amount),
    b: Math.round(from.b + (to.b - from.b) * amount),
    a: Math.round(from.a + (to.a - from.a) * amount),
  }
}

function linearChannel(value: number): number {
  const channel = value / 255
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(color: RGBA): number {
  return (
    0.2126 * linearChannel(color.r) +
    0.7152 * linearChannel(color.g) +
    0.0722 * linearChannel(color.b)
  )
}

function rgbaContrast(left: RGBA, right: RGBA): number {
  const l1 = relativeLuminance(left)
  const l2 = relativeLuminance(right)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function adjustHighContrastPair(bg: RGBA, fg: RGBA, dark: boolean): [RGBA, RGBA] {
  const bgTarget = dark ? BLACK : WHITE
  const fgTarget = dark ? WHITE : BLACK
  let nextBg = bg
  let nextFg = fg
  for (const amount of [0.35, 0.55, 0.75, 0.9, 1]) {
    nextBg = mixColor(bg, bgTarget, amount)
    nextFg = mixColor(fg, fgTarget, amount)
    if (rgbaContrast(nextBg, nextFg) >= 7) break
  }
  return [nextBg, nextFg]
}

export function contrastRatio(left: string, right: string): number {
  const a = parseColor(left)
  const b = parseColor(right)
  if (!a || !b) return 1
  const l1 = relativeLuminance(a)
  const l2 = relativeLuminance(b)
  const high = Math.max(l1, l2)
  const low = Math.min(l1, l2)
  return (high + 0.05) / (low + 0.05)
}

export function inkOnColor(fill: RGBA): RGBA {
  const lum = relativeLuminance(fill)
  const blackRatio = (lum + 0.05) / 0.05
  const whiteRatio = 1.05 / (lum + 0.05)
  return blackRatio >= whiteRatio ? BLACK : WHITE
}

export function inkOn(fill: string): string {
  const parsed = parseColor(fill)
  return toCSS(parsed ? inkOnColor(parsed) : WHITE)
}

export function withAlpha(color: string, alpha: number): string {
  const parsed = parseColor(color)
  if (!parsed) return color
  return toCSS({ ...parsed, a: Math.round(parsed.a * Math.min(1, Math.max(0, alpha))) })
}

export function mix(from: string, to: string, amount: number): string {
  const a = parseColor(from)
  const b = parseColor(to)
  if (!a || !b) return from
  return toCSS(mixColor(a, b, Math.min(1, Math.max(0, amount))))
}

function dyeOf(color: RGBA): { c: number; h: number } {
  const r = linearChannel(color.r)
  const g = linearChannel(color.g)
  const b = linearChannel(color.b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  let hue = (Math.atan2(bb, a) * 180) / Math.PI
  if (hue < 0) hue += 360
  return { c: Math.hypot(a, bb), h: hue }
}

function linearFromOKLCH(lightness: number, chroma: number, hue: number): [number, number, number] {
  const rad = (hue * Math.PI) / 180
  const a = chroma * Math.cos(rad)
  const bb = chroma * Math.sin(rad)
  const lc = lightness + 0.3963377774 * a + 0.2158037573 * bb
  const mc = lightness - 0.1055613458 * a - 0.0638541728 * bb
  const sc = lightness - 0.0894841775 * a - 1.291485548 * bb
  const l = lc * lc * lc
  const m = mc * mc * mc
  const s = sc * sc * sc
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

function inGamut(lightness: number, chroma: number, hue: number): boolean {
  return linearFromOKLCH(lightness, chroma, hue).every((v) => v >= -1e-7 && v <= 1 + 1e-7)
}

function toned(lightness: number, dye: { c: number; h: number }): RGBA {
  let chroma = dye.c
  if (!inGamut(lightness, chroma, dye.h)) {
    let low = 0
    let high = chroma
    for (let step = 0; step < 24; step += 1) {
      const mid = (low + high) / 2
      if (inGamut(lightness, mid, dye.h)) low = mid
      else high = mid
    }
    chroma = low
  }
  const encode = (value: number): number => {
    const x = Math.min(Math.max(value, 0), 1)
    const gamma = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055
    return Math.floor(gamma * 255 + 0.5)
  }
  const [r, g, b] = linearFromOKLCH(lightness, chroma, dye.h)
  return { r: encode(r), g: encode(g), b: encode(b), a: 255 }
}

function parsedRoles(input: PaletteRoles | null | undefined): Record<string, RGBA> {
  const out: Record<string, RGBA> = {}
  if (!input) return out
  for (const [key, value] of Object.entries(input)) {
    if (typeof value !== 'string') continue
    const parsed = parseColor(value)
    if (parsed) out[key] = parsed
  }
  return out
}

function finishRoles(
  raw: Record<string, RGBA>,
  steps: (typeof LITHIC_TOKENS.tone)[keyof typeof LITHIC_TOKENS.tone],
  dark: boolean,
): LithicRoles {
  const minerals = dark ? LITHIC_TOKENS.minerals.dark : LITHIC_TOKENS.minerals.light
  const jade = parseColor(minerals.jade)!
  const lapis = parseColor(minerals.lapis)!
  const amber = parseColor(minerals.amber)!
  const jasper = raw.jasper!
  const sel = raw.sel!
  const fg = raw.fg!
  const container = raw.container ?? { ...sel, a: Math.round(255 * (dark ? 0.16 : 0.14)) }
  const containerInk = raw.containerInk ?? fg

  const mineralFields = {
    alive: toCSS(toned(steps.mineralField, { c: LITHIC_TOKENS.dye.mineral.jade, h: dyeOf(jade).h })),
    becoming: toCSS(toned(steps.mineralField, { c: LITHIC_TOKENS.dye.mineral.lapis, h: dyeOf(lapis).h })),
    attention: toCSS(toned(steps.mineralField, { c: LITHIC_TOKENS.dye.mineral.amber, h: dyeOf(amber).h })),
    failed: toCSS(toned(steps.mineralField, { c: LITHIC_TOKENS.dye.mineral.jasper, h: dyeOf(jasper).h })),
  }

  return {
    ground: toCSS(raw.ground!),
    stone1: toCSS(raw.stone1!),
    stone2: toCSS(raw.stone2!),
    stone3: toCSS(raw.stone3!),
    stone4: toCSS(raw.stone4!),
    slab: toCSS(raw.slab!),
    field: toCSS(raw.field!),
    vein: toCSS(raw.vein!),
    edge: toCSS(raw.edge!),
    fg: toCSS(fg),
    fg2: toCSS(raw.fg2!),
    fg3: toCSS(raw.fg3!),
    sel: toCSS(sel),
    onSel: toCSS(raw.onSel!),
    onSel2: toCSS(raw.onSel2!),
    container: toCSS(container),
    containerInk: toCSS(containerInk),
    gold: toCSS(raw.gold!),
    onGold: toCSS(raw.onGold!),
    goldInk: toCSS(raw.goldInk!),
    jade: toCSS(jade),
    lapis: toCSS(lapis),
    amber: toCSS(amber),
    jasper: toCSS(jasper),
    jasperInk: toCSS(inkOnColor(jasper)),
    scrim: toCSS(raw.scrim!),
    dark,
    mineralFields,
  }
}

export function rolesFromPalette(
  palette: PaletteRoles | null | undefined,
  options: {
    mode?: ThemeMode
    contrast?: ContrastLevel
    tint?: TintLevel
    design?: DesignStyle
    edition?: string
  } = {},
): LithicRoles {
  const mode = options.mode ?? 'dark'
  const contrast = options.contrast ?? 'standard'
  const tint = options.tint ?? 'off'
  const design = options.design ?? 'lithic'
  const paletteRoles = mode === 'follow' ? parsedRoles(palette) : {}
  const hasRoles = Object.keys(paletteRoles).length > 0
  const surface = paletteRoles.surface
  const dark =
    mode === 'follow'
      ? !surface || (0.299 * surface.r + 0.587 * surface.g + 0.114 * surface.b) / 255 <= 0.5
      : mode === 'dark'

  const key = `${dark ? 'dark' : 'light'}${contrast === 'high' ? 'High' : ''}` as const
  const steps = LITHIC_TOKENS.tone[key]
  const table = LITHIC_TOKENS.signature[key]

  const signatureMap: Record<string, RGBA> = {}
  for (const [k, v] of Object.entries(table)) {
    signatureMap[k] = parseColor(v)!
  }

  if (!hasRoles) {
    const editionKey = options.edition?.toLowerCase() ?? ''
    const signalHex = LITHIC_TOKENS.edition[editionKey]
    if (signalHex) {
      const signal = parseColor(signalHex)!
      signatureMap.gold = signal
      signatureMap.goldInk = signal
      signatureMap.onGold = inkOnColor(signal)
    }
    return finishRoles(signatureMap, steps, dark)
  }

  // Dyed Lithic ladder (always computed as base, and used directly in Lithic style)
  const dye = LITHIC_TOKENS.dye
  const fallback = dye.fallback
  let neutral: { c: number; h: number } = { c: fallback.stoneChroma, h: fallback.neutralHue }
  let groundChroma: number = fallback.groundChroma
  let ink: { c: number; h: number } = { c: fallback.inkChroma, h: fallback.neutralHue }

  if (surface) {
    const sd = dyeOf(surface)
    const factor = tint === 'low' ? dye.tint.low : tint === 'medium' ? dye.tint.medium : 1
    neutral = { c: Math.min(dye.chroma.stone, sd.c) * factor, h: sd.h }
    groundChroma = Math.min(dye.chroma.ground, sd.c * dye.boost.ground) * factor
  }
  const onSurface = paletteRoles[LITHIC_TOKENS.palette.dye.ink]
  if (onSurface) {
    const id = dyeOf(onSurface)
    ink = { c: Math.min(dye.chroma.ink, id.c), h: id.h }
  }

  const veinDye = { c: neutral.c * dye.boost.vein, h: neutral.h }
  const dyed: Record<string, RGBA> = {
    ground: toned(steps.ground, { c: groundChroma, h: neutral.h }),
    stone1: toned(steps.stone1, neutral),
    stone2: toned(steps.stone2, neutral),
    stone3: toned(steps.stone3, neutral),
    stone4: toned(steps.stone4, neutral),
    slab: toned(steps.slab, neutral),
    field: toned(steps.field, neutral),
    vein: toned(steps.vein, veinDye),
    edge: toned(steps.edge, veinDye),
    fg: toned(steps.fg, ink),
    fg2: toned(steps.fg2, ink),
    fg3: toned(steps.fg3, ink),
    scrim: signatureMap.scrim!,
  }

  let gold: { c: number; h: number } = { c: fallback.goldChroma, h: fallback.goldHue }
  const jasperDye: { c: number; h: number } = { c: dye.chroma.jasper, h: fallback.jasperHue }
  let selDye: { c: number; h: number } = { c: fallback.selChroma, h: fallback.neutralHue }

  const scrimRole = paletteRoles[LITHIC_TOKENS.palette.accents.scrim]
  if (scrimRole) {
    dyed.scrim = {
      ...scrimRole,
      a: Math.round(scrimRole.a * (dark ? LITHIC_TOKENS.alpha.scrimDark : LITHIC_TOKENS.alpha.scrimLight)),
    }
  }
  const primaryRole = paletteRoles[LITHIC_TOKENS.palette.accents.gold]
  if (primaryRole) {
    const pd = dyeOf(primaryRole)
    gold = { c: Math.min(dye.chroma.gold, pd.c * dye.boost.gold), h: pd.h }
  }
  const secCont = paletteRoles[LITHIC_TOKENS.palette.accents.sel]
  if (secCont) {
    const toward = paletteRoles[LITHIC_TOKENS.palette.accents.selMix]
    const mixed = toward ? mixColor(secCont, toward, LITHIC_TOKENS.alpha.selMix) : secCont
    const md = dyeOf(mixed)
    selDye = { c: Math.min(dye.chroma.sel, md.c), h: md.h }
  }
  const errRole = paletteRoles[LITHIC_TOKENS.palette.accents.jasper]
  if (errRole) jasperDye.h = dyeOf(errRole).h

  dyed.gold = toned(steps.gold, gold)
  dyed.goldInk = toned(steps.goldInk, gold)
  dyed.onGold = toned(steps.onGold, { c: dye.chroma.onGold, h: gold.h })
  dyed.jasper = toned(steps.jasper, jasperDye)
  dyed.sel = toned(steps.sel, selDye)
  dyed.onSel = toned(steps.onSel, { c: dye.chroma.onSel, h: selDye.h })
  dyed.onSel2 = mixColor(dyed.onSel, dyed.sel, LITHIC_TOKENS.alpha.onSel2)

  // Material, Adwaita, and Fluent consume Material roles directly when following wallpaper
  if (STYLE_PROFILES[design].desktopPalette && surface) {
    const take = (target: string, keyName: string) => {
      const val = paletteRoles[keyName]
      if (val) dyed[target] = val
    }
    take('ground', 'surface')
    take('stone1', 'surfaceContainerLow')
    take('stone2', 'surface')
    take('stone3', 'surfaceContainer')
    take('stone4', 'surfaceContainerHigh')
    take('slab', 'surface')
    take('field', 'surfaceContainerHighest')
    take('vein', 'outlineVariant')
    take('edge', 'outline')
    take('fg', 'onSurface')
    if (contrast === 'high') {
      const [highBg, highFg] = adjustHighContrastPair(dyed.ground!, dyed.fg!, dark)
      dyed.ground = highBg
      dyed.fg = highFg
    }
    take('fg2', 'onSurfaceVariant')
    if (paletteRoles.onSurfaceVariant && paletteRoles.surface) {
      dyed.fg3 = mixColor(paletteRoles.onSurfaceVariant, paletteRoles.surface, 0.22)
    }
    if (paletteRoles.primary) {
      dyed.sel = paletteRoles.primary
      dyed.onSel = paletteRoles.onPrimary ?? inkOnColor(paletteRoles.primary)
    } else if (paletteRoles.onPrimary) {
      dyed.onSel = paletteRoles.onPrimary
    }
    dyed.onSel2 = mixColor(dyed.onSel, dyed.sel, LITHIC_TOKENS.alpha.onSel2)
    take('gold', 'tertiary')
    take('goldInk', 'tertiary')
    take('onGold', 'onTertiary')
    take('jasper', 'error')
    take('container', 'secondaryContainer')
    take('containerInk', 'onSecondaryContainer')
  }

  return finishRoles(dyed, steps, dark)
}

export function planesFor(design: DesignStyle, roles: LithicRoles): StylePlanes {
  switch (design) {
    case 'material':
      return {
        side: roles.ground,
        pane: roles.stone1,
        paneStroke: 'transparent',
        card: roles.stone3,
        cardStroke: 'transparent',
      }
    case 'adwaita':
      return {
        side: roles.stone3,
        pane: roles.ground,
        paneStroke: 'transparent',
        card: roles.stone4,
        cardStroke: 'transparent',
      }
    case 'fluent':
      return {
        side: roles.ground,
        pane: roles.stone3,
        paneStroke: roles.vein,
        card: roles.stone4,
        cardStroke: withAlpha(roles.vein, 0.7),
      }
    default:
      return {
        side: roles.ground,
        pane: roles.stone2,
        paneStroke: roles.vein,
        card: roles.slab,
        cardStroke: roles.vein,
      }
  }
}

export function cornerRadius(design: DesignStyle, cut: number, width: number, height: number): number {
  const profile = STYLE_PROFILES[design]
  if (!profile.round || cut <= 0) return cut
  const least = Math.max(0, Math.min(width, height))
  if (least <= profile.pill) return least / 2
  return Math.min(cut * profile.scale, profile.max, least / 2)
}

export function stoneForTone(roles: LithicRoles, tone: MineralTone): string {
  if (tone === 'alive') return roles.jade
  if (tone === 'becoming') return roles.lapis
  if (tone === 'attention' || tone === 'paused') return roles.amber
  if (tone === 'failed') return roles.jasper
  return roles.vein
}

export interface ThemeStoreState {
  design: DesignStyle
  colours: 'ryoku' | 'wallpaper'
  mode: ThemeMode
  contrast: ContrastLevel
  tint: TintLevel
  reduceMotion: boolean
  gloss: boolean
  edition: string
  source: 'signature' | 'wallpaper' | 'scheme' | 'host'
  rawPalette: PaletteRoles | null
  roles: LithicRoles
  planes: StylePlanes
}

const DEFAULT_ROLES = rolesFromPalette(null, { mode: 'dark', contrast: 'standard', tint: 'off', design: 'lithic' })

export const useTheme = create<ThemeStoreState>(() => ({
  design: 'lithic',
  colours: 'ryoku',
  mode: 'dark',
  contrast: 'standard',
  tint: 'off',
  reduceMotion: false,
  gloss: true,
  edition: '',
  source: 'signature',
  rawPalette: null,
  roles: DEFAULT_ROLES,
  planes: planesFor('lithic', DEFAULT_ROLES),
}))

let snapTimer = 0
let snapRaf = 0
let snapGen = 0
let lastDesktop: DesktopTheme | null = null

function markSnap(root: HTMLElement): void {
  const gen = ++snapGen
  root.setAttribute('data-l-snap', '')
  if (snapTimer) {
    window.clearTimeout(snapTimer)
    snapTimer = 0
  }
  if (snapRaf && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(snapRaf)
    snapRaf = 0
  }
  if (typeof window.requestAnimationFrame === 'function') {
    snapRaf = window.requestAnimationFrame(() => {
      if (gen !== snapGen) return
      snapRaf = window.requestAnimationFrame(() => {
        if (gen !== snapGen) return
        snapRaf = 0
        root.removeAttribute('data-l-snap')
      })
    })
  } else {
    snapTimer = window.setTimeout(() => {
      if (gen !== snapGen) return
      snapTimer = 0
      root.removeAttribute('data-l-snap')
    }, 32)
  }
}

function queryOverrides(): Partial<DesktopTheme> {
  if (typeof window === 'undefined') return {}
  const params = new URLSearchParams(window.location.search)
  const out: Partial<DesktopTheme> = {}
  const design = params.get('design')
  if (design === 'lithic' || design === 'material' || design === 'adwaita' || design === 'fluent') {
    out.design = design
  }
  const mode = params.get('mode')
  if (mode === 'dark' || mode === 'light' || mode === 'follow') {
    out.mode = mode
    out.colours = mode === 'follow' ? 'wallpaper' : 'ryoku'
  }
  const contrast = params.get('contrast')
  if (contrast === 'standard' || contrast === 'high') out.contrast = contrast
  const tint = params.get('tint')
  if (tint === 'off' || tint === 'low' || tint === 'medium') out.tint = tint
  const gloss = params.get('gloss')
  if (gloss === '0' || gloss === 'false') out.gloss = false
  else if (gloss === '1' || gloss === 'true') out.gloss = true
  const reduce = params.get('reduce')
  if (reduce === '1' || reduce === 'true') out.reduceMotion = true
  else if (reduce === '0' || reduce === 'false') out.reduceMotion = false
  return out
}

function effectiveReducedMotion(appReduce: boolean): boolean {
  if (appReduce) return true
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function writeRolesToRoot(
  roles: LithicRoles,
  design: DesignStyle,
  reduceMotion: boolean,
  source: string,
  root: HTMLElement = document.documentElement,
): void {
  markSnap(root)
  const planes = planesFor(design, roles)
  const style = root.style

  style.setProperty('--lithic-ground', roles.ground)
  style.setProperty('--lithic-stone1', roles.stone1)
  style.setProperty('--lithic-stone2', roles.stone2)
  style.setProperty('--lithic-stone3', roles.stone3)
  style.setProperty('--lithic-stone4', roles.stone4)
  style.setProperty('--lithic-slab', roles.slab)
  style.setProperty('--lithic-field', roles.field)
  style.setProperty('--lithic-vein', roles.vein)
  style.setProperty('--lithic-edge', roles.edge)
  style.setProperty('--lithic-fg', roles.fg)
  style.setProperty('--lithic-fg2', roles.fg2)
  style.setProperty('--lithic-fg3', roles.fg3)
  style.setProperty('--lithic-sel', roles.sel)
  style.setProperty('--lithic-on-sel', roles.onSel)
  style.setProperty('--lithic-on-sel2', roles.onSel2)
  style.setProperty('--lithic-container', roles.container)
  style.setProperty('--lithic-container-ink', roles.containerInk)
  style.setProperty('--lithic-gold', roles.gold)
  style.setProperty('--lithic-on-gold', roles.onGold)
  style.setProperty('--lithic-gold-ink', roles.goldInk)
  style.setProperty('--lithic-jade', roles.jade)
  style.setProperty('--lithic-lapis', roles.lapis)
  style.setProperty('--lithic-amber', roles.amber)
  style.setProperty('--lithic-jasper', roles.jasper)
  style.setProperty('--lithic-jasper-ink', roles.jasperInk)
  style.setProperty('--lithic-scrim', roles.scrim)

  style.setProperty('--lithic-mineral-field-alive', roles.mineralFields.alive)
  style.setProperty('--lithic-mineral-field-becoming', roles.mineralFields.becoming)
  style.setProperty('--lithic-mineral-field-attention', roles.mineralFields.attention)
  style.setProperty('--lithic-mineral-field-failed', roles.mineralFields.failed)

  style.setProperty('--lithic-pane-side', planes.side)
  style.setProperty('--lithic-pane-page', planes.pane)
  style.setProperty('--lithic-pane-page-stroke', planes.paneStroke)
  style.setProperty('--lithic-pane-card', planes.card)
  style.setProperty('--lithic-pane-card-stroke', planes.cardStroke)

  style.setProperty('--lithic-wash-line', withAlpha(roles.fg, roles.dark ? 0.08 : 0.1))
  style.setProperty('--lithic-wash-guide', withAlpha(roles.fg, roles.dark ? 0.16 : 0.2))
  style.setProperty('--lithic-wash-guide-lit', withAlpha(roles.fg, roles.dark ? 0.36 : 0.42))
  style.setProperty('--lithic-wash-hover', withAlpha(roles.fg, roles.dark ? 0.06 : 0.07))
  style.setProperty('--lithic-wash-press', withAlpha(roles.fg, roles.dark ? 0.1 : 0.12))

  root.dataset.lMode = roles.dark ? 'dark' : 'light'
  root.dataset.lDesign = design
  root.dataset.lPalette = source
  root.toggleAttribute('data-l-reduce', effectiveReducedMotion(reduceMotion))
  style.colorScheme = roles.dark ? 'dark' : 'light'
}

export function applyDesktopTheme(desktop: DesktopTheme | null | undefined): void {
  const base: DesktopTheme = desktop ??
    lastDesktop ?? {
      design: 'lithic',
      colours: 'ryoku',
      mode: 'dark',
      contrast: 'standard',
      tint: 'off',
      reduceMotion: false,
      gloss: true,
      source: 'signature',
      palette: null,
    }
  lastDesktop = base

  const overrides = queryOverrides()
  const design = overrides.design ?? base.design ?? 'lithic'
  const mode = overrides.mode ?? base.mode ?? 'dark'
  const colours = overrides.colours ?? base.colours ?? (mode === 'follow' ? 'wallpaper' : 'ryoku')
  const contrast = overrides.contrast ?? base.contrast ?? 'standard'
  const tint = overrides.tint ?? base.tint ?? 'off'
  const gloss = overrides.gloss ?? base.gloss ?? true
  const reduceMotion = overrides.reduceMotion ?? base.reduceMotion ?? false
  const rawPalette = base.palette ?? null
  const source = mode === 'follow' && rawPalette ? (base.source ?? 'wallpaper') : 'signature'

  const roles = rolesFromPalette(rawPalette, {
    mode,
    contrast,
    tint,
    design,
    edition: base.edition,
  })
  const planes = planesFor(design, roles)
  writeRolesToRoot(roles, design, reduceMotion, source)

  useTheme.setState({
    design,
    colours,
    mode,
    contrast,
    tint,
    reduceMotion: effectiveReducedMotion(reduceMotion),
    gloss,
    edition: base.edition ?? '',
    source,
    rawPalette,
    roles,
    planes,
  })
}

export function applyPalette(palette: PaletteRoles | null | undefined): void {
  if (!palette) {
    applyDesktopTheme(lastDesktop)
    return
  }
  const current = lastDesktop ?? {
    design: 'lithic',
    colours: 'wallpaper',
    mode: 'follow',
    contrast: 'standard',
    tint: 'off',
    reduceMotion: false,
    gloss: true,
    source: 'wallpaper',
  }
  applyDesktopTheme({
    ...current,
    palette,
  })
}

export function initThemeRuntime(): () => void {
  const root = document.documentElement
  const focusKeys = new Set([
    'Tab',
    'ArrowUp',
    'ArrowRight',
    'ArrowDown',
    'ArrowLeft',
    'Home',
    'End',
    'PageUp',
    'PageDown',
  ])
  const onKeyDown = (event: KeyboardEvent) => {
    if (focusKeys.has(event.key)) root.toggleAttribute('data-l-keyboard', true)
  }
  const onPointer = () => root.removeAttribute('data-l-keyboard')

  document.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('pointerdown', onPointer, true)
  document.addEventListener('mousedown', onPointer, true)
  document.addEventListener('touchstart', onPointer, { capture: true, passive: true })

  const query =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  const onMediaChange = () => applyDesktopTheme(lastDesktop)
  query?.addEventListener('change', onMediaChange)

  applyDesktopTheme(lastDesktop)

  return () => {
    document.removeEventListener('keydown', onKeyDown, true)
    document.removeEventListener('pointerdown', onPointer, true)
    document.removeEventListener('mousedown', onPointer, true)
    document.removeEventListener('touchstart', onPointer, true)
    query?.removeEventListener('change', onMediaChange)
  }
}
