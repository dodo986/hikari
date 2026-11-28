import type { PageName, Route } from '../router'

export interface PageSpec {
  id: PageName
  index: string
  label: string
  place: string
  kanji: string
  motto: string
  glyph: string
  code: string
  section: 'main' | 'footer' | 'detail'
}

export const PAGE_SPECS: Record<PageName, PageSpec> = {
  now: {
    id: 'now',
    index: '00',
    label: 'Now',
    place: 'Hikari · Now',
    kanji: '光 · 今',
    motto: 'Open, play, leave cleanly',
    glyph: 'bolt',
    code: 'HKR-00',
    section: 'main',
  },
  library: {
    id: 'library',
    index: '01',
    label: 'Library',
    place: 'Hikari · Library',
    kanji: '蔵書 · 一',
    motto: 'Installed titles, sorted and ready',
    glyph: 'sports_esports',
    code: 'HKR-01',
    section: 'main',
  },
  game: {
    id: 'game',
    index: '01.X',
    label: 'Title',
    place: 'Hikari · Title',
    kanji: '作品 · 詳',
    motto: 'Launch options, prefix and runtime',
    glyph: 'sports_esports',
    code: 'HKR-01X',
    section: 'detail',
  },
  store: {
    id: 'store',
    index: '02',
    label: 'Store',
    place: 'Hikari · Catalogue',
    kanji: '目録 · 二',
    motto: 'Owned games across your stores',
    glyph: 'storefront',
    code: 'HKR-02',
    section: 'main',
  },
  mods: {
    id: 'mods',
    index: '03',
    label: 'Mods',
    place: 'Hikari · Mods',
    kanji: '改変 · 三',
    motto: 'Stage files cleanly before deploy',
    glyph: 'extension',
    code: 'HKR-03',
    section: 'main',
  },
  downloads: {
    id: 'downloads',
    index: '04',
    label: 'Activity',
    place: 'Hikari · Activity',
    kanji: '進行 · 四',
    motto: 'Live installs and open sessions',
    glyph: 'download',
    code: 'HKR-04',
    section: 'main',
  },
  accounts: {
    id: 'accounts',
    index: '05',
    label: 'Accounts',
    place: 'Hikari · Accounts',
    kanji: '口座 · 五',
    motto: 'Store sessions and modding keys',
    glyph: 'person',
    code: 'HKR-05',
    section: 'main',
  },
  settings: {
    id: 'settings',
    index: '06',
    label: 'Settings',
    place: 'Hikari · Settings',
    kanji: '設定 · 六',
    motto: 'Daemon, runners, artwork and logs',
    glyph: 'settings',
    code: 'HKR-06',
    section: 'footer',
  },
  about: {
    id: 'about',
    index: '07',
    label: 'About',
    place: 'Hikari · Colophon',
    kanji: '奥付 · 七',
    motto: 'Lithic edition for Linux storefronts',
    glyph: 'info',
    code: 'HKR-07',
    section: 'footer',
  },
}

export const RAIL_MAIN_PAGES: PageSpec[] = [
  PAGE_SPECS.now,
  PAGE_SPECS.library,
  PAGE_SPECS.store,
  PAGE_SPECS.mods,
  PAGE_SPECS.downloads,
  PAGE_SPECS.accounts,
]

export const RAIL_FOOTER_PAGES: PageSpec[] = [PAGE_SPECS.settings, PAGE_SPECS.about]

export function activeRailPage(route: Route): PageName {
  if (route.page === 'game') return 'library'
  return route.page
}
