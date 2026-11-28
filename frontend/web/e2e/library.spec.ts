import { expect, test } from '@playwright/test'

test.describe('now cover', () => {
  test('opens on 00 Now with featured plate and store breakdown', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('§ 00')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('Titles by store')).toBeVisible()
  })
})

test.describe('library & store', () => {
  test('renders installed games and switches between grid and list inspector', async ({ page }) => {
    await page.goto('/#/library')
    const tiles = page.getByTestId('tile')
    await expect(tiles.first()).toBeVisible()
    const installedCount = await tiles.count()
    expect(installedCount).toBeGreaterThan(0)

    await page.getByTestId('chip-all').click()
    const allCount = await tiles.count()
    expect(allCount).toBeGreaterThan(installedCount)

    await page.getByRole('button', { name: 'List' }).click()
    await expect(page.getByRole('list', { name: 'Games list' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open game page' })).toBeVisible()
  })

  test('search narrows the library grid', async ({ page }) => {
    await page.goto('/#/library')
    await page.getByTestId('chip-all').click()
    await page.getByRole('searchbox').fill('sushi')
    await expect(page.getByTestId('tile')).toHaveCount(1)
    await expect(page.getByTestId('tile')).toHaveAttribute('data-title', /Sushi/i)
  })

  test('store chips filter by storefront', async ({ page }) => {
    await page.goto('/#/library')
    await page.getByTestId('chip-all').click()
    await page.getByTestId('chip-gog').click()
    await expect(page.getByTestId('tile').first()).toBeVisible()
    const stores = await page.getByTestId('tile').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-store')),
    )
    expect(stores.length).toBeGreaterThan(0)
    expect(stores.every((store) => store === 'gog')).toBe(true)
  })

  test('store catalogue shows all storefront titles', async ({ page }) => {
    await page.goto('/#/store')
    await expect(page.getByText('§ 02')).toBeVisible()
    await expect(page.getByTestId('tile').first()).toBeVisible()
  })

  test('cover art loads cleanly through daemon bridge', async ({ page }) => {
    await page.goto('/#/library')
    const image = page.locator('[data-testid=tile] img').first()
    await expect(image).toBeVisible()
    const loaded = await image.evaluate((node) => (node as HTMLImageElement).naturalWidth > 0)
    expect(loaded).toBe(true)
  })
})

test.describe('grid FLIP motion', () => {
  const games = [
    { store: 'gog', id: 'a', title: 'Alpha', installed: true, platform: 'linux', last_played: '2020-01-01T00:00:00Z' },
    { store: 'gog', id: 'b', title: 'Beta', installed: true, platform: 'linux', last_played: '2025-01-01T00:00:00Z' },
    { store: 'gog', id: 'c', title: 'Gamma', installed: true, platform: 'linux' },
  ]

  const stubLibrary = async (page: import('@playwright/test').Page, list: unknown = games) => {
    await page.addInitScript((list: unknown) => {
      const Real = window.WebSocket
      window.WebSocket = class extends Real {
        override send(payload: string) {
          const frame = JSON.parse(payload) as { id: number; method: string }
          if (frame.method !== 'library.list') return super.send(payload)
          queueMicrotask(() => {
            this.dispatchEvent(
              new MessageEvent('message', {
                data: JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: { games: list } }),
              }),
            )
          })
        }
      }
    }, list)
  }

  test('sorting moves tiles smoothly instead of snapping', async ({ page }) => {
    await stubLibrary(page)
    await page.goto('/#/library')
    await expect(page.getByTestId('tile')).toHaveCount(3)
    const beta = page.locator('[data-testid=tile][data-title="Beta"]')
    const betaBefore = await beta.boundingBox()
    await expect(page.getByTestId('tile').first()).toHaveAttribute('data-title', 'Alpha')

    await page.getByRole('combobox', { name: 'Sort order' }).click()
    await page.getByRole('option', { name: 'Sort: Recently played' }).click()
    await page.waitForTimeout(350)

    const betaAfter = await beta.boundingBox()
    await expect(page.getByTestId('tile').first()).toHaveAttribute('data-title', 'Beta')
    expect(betaAfter!.x).toBeLessThan(betaBefore!.x - 100)
  })
})
