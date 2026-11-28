import { describe, expect, it } from 'vitest'
import { coverChoices } from '../src/lib/artwork'

describe('cover search results', () => {
  it('turns the games-with-covers answer into one tile per cover', () => {
    // The shape artwork.search really returns: a matching game, its covers under
    // `covers`. The dialog used to read a top-level `url` that was never sent, so
    // every tile was blank and a click left the chosen cover undefined.
    const choices = coverChoices([
      {
        id: '7',
        name: 'Cyberpunk 2077',
        source: 'steamgriddb',
        covers: [
          { url: 'https://cdn.steamgriddb.com/1.png', thumb: 'https://cdn.steamgriddb.com/t1.png', width: 600, height: 900 },
          { url: 'https://cdn.steamgriddb.com/2.png', thumb: 'https://cdn.steamgriddb.com/t2.png', width: 600, height: 900 },
        ],
      },
    ])
    expect(choices).toEqual([
      {
        url: 'https://cdn.steamgriddb.com/1.png',
        thumb: 'https://cdn.steamgriddb.com/t1.png',
        label: 'Cyberpunk 2077 · 600×900',
      },
      {
        url: 'https://cdn.steamgriddb.com/2.png',
        thumb: 'https://cdn.steamgriddb.com/t2.png',
        label: 'Cyberpunk 2077 · 600×900',
      },
    ])
  })

  it('keeps the keyless Steam fallback covers', () => {
    const choices = coverChoices([
      {
        id: '1097150',
        name: 'Fall Guys',
        source: 'steam',
        covers: [
          {
            url: 'https://cdn.akamai.steamstatic.com/steam/apps/1097150/header.jpg',
            thumb: 'https://cdn.steam/tiny.jpg',
            width: 460,
            height: 215,
          },
        ],
      },
    ])
    expect(choices).toHaveLength(1)
    expect(choices[0]!.url).toContain('1097150/header.jpg')
    expect(choices[0]!.label).toBe('Fall Guys · 460×215')
  })

  it('drops covers without a url instead of passing undefined on', () => {
    const choices = coverChoices([
      {
        name: 'Broken',
        covers: [{ thumb: 'https://cdn/t.png' }, { url: '   ' }, { url: 'https://cdn/ok.png' }],
      },
      { name: 'No covers' },
      {},
      null,
    ])
    expect(choices).toEqual([{ url: 'https://cdn/ok.png', thumb: undefined, label: 'Broken' }])
  })

  it('does not offer the same cover twice, so the tiles keep unique keys', () => {
    const choices = coverChoices([
      { name: 'A', covers: [{ url: 'https://cdn/x.png' }] },
      { name: 'B', covers: [{ url: 'https://cdn/x.png' }] },
    ])
    expect(choices.map((choice) => choice.url)).toEqual(['https://cdn/x.png'])
  })

  it('survives a result with no candidates at all', () => {
    expect(coverChoices(undefined)).toEqual([])
    expect(coverChoices(null)).toEqual([])
    expect(coverChoices([])).toEqual([])
  })
})