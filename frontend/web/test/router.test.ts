import { describe, expect, it } from 'vitest'
import { href, parseRoute } from '../src/router'

describe('route parsing', () => {
  it('reads the page from the hash', () => {
    expect(parseRoute('#/now')).toEqual({ page: 'now' })
    expect(parseRoute('#/library')).toEqual({ page: 'library' })
    expect(parseRoute('#/store')).toEqual({ page: 'store' })
    expect(parseRoute('#/settings')).toEqual({ page: 'settings' })
  })

  it('reads a game route with its store and id', () => {
    expect(parseRoute('#/game/epic/nativegame')).toEqual({ page: 'game', store: 'epic', id: 'nativegame' })
    expect(parseRoute('#/game/local/a%20b')).toEqual({ page: 'game', store: 'local', id: 'a b' })
  })

  it('falls back to the now cover for anything unknown', () => {
    expect(parseRoute('')).toEqual({ page: 'now' })
    expect(parseRoute('#/')).toEqual({ page: 'now' })
    expect(parseRoute('#/nope')).toEqual({ page: 'now' })
    expect(parseRoute('#/mods')).toEqual({ page: 'mods' })
    expect(parseRoute('#/mods/skyrim')).toEqual({ page: 'mods', game: 'skyrim' })
  })

  it('round trips through href', () => {
    const route = { page: 'game' as const, store: 'gog', id: 'a/b' }
    expect(parseRoute(href(route))).toEqual(route)
    expect(href({ page: 'now' })).toBe('#/now')
    expect(href({ page: 'downloads' })).toBe('#/downloads')
  })
})
