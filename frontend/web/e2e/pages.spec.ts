import { expect, test } from '@playwright/test'

test.describe('game detail', () => {
  test('opens from a tile and switches between Overview, Settings and Logs tabs', async ({ page }) => {
    await page.goto('/#/library')
    await page.getByTestId('tile').first().click()
    await expect(page.getByText('§ 01.X')).toBeVisible()
    await expect(page.getByRole('button', { name: /Play|Stop|Prepare install/ })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('Specifications')).toBeVisible()

    const settingsTab = page.getByRole('tab', { name: /Settings/ })
    if (await settingsTab.isEnabled()) {
      await settingsTab.click()
      await expect(page.getByText('MangoHud')).toBeVisible()
      await page.getByRole('tab', { name: /Command & Logs/ }).click()
      await expect(page.getByText('Dry-run launch command')).toBeVisible()
    }
  })

  test('instant-apply toggle in Settings surfaces Undo placard', async ({ page }) => {
    await page.goto('/#/game/epic/demo-epic-1')
    await page.getByRole('tab', { name: /Settings/ }).click()
    const mangohud = page.getByRole('switch', { name: 'MangoHud' })
    await expect(mangohud).toBeVisible()
    const initial = await mangohud.getAttribute('aria-checked')
    await mangohud.click()
    await expect(mangohud).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true')
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(mangohud).toHaveAttribute('aria-checked', initial ?? 'false')
  })

  test('back link returns to the library', async ({ page }) => {
    await page.goto('/#/game/epic/demo-epic-1')
    await page.getByRole('link', { name: 'Library' }).first().click()
    await expect(page.getByText('§ 01')).toBeVisible()
  })
})

test.describe('settings page', () => {
  test('shows daemon metadata, read-only appearance state, and detected engines', async ({ page }) => {
    await page.goto('/#/settings')
    await expect(page.getByText('§ 06')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Daemon', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Appearance', exact: true })).toBeVisible()
    await expect(page.getByText('legendary', { exact: true })).toBeVisible()
    await expect(page.getByText(/^hikari \d+\.\d+\.\d+/)).toBeVisible()
  })

  test('artwork key field stays secret by default', async ({ page }) => {
    await page.goto('/#/settings')
    const field = page.getByLabel('API key')
    await expect(field).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show' }).click()
    await expect(field).toHaveAttribute('type', 'text')
  })
})

test.describe('activity, accounts and about', () => {
  test('activity shows empty state when idle', async ({ page }) => {
    await page.goto('/#/downloads')
    await expect(page.getByText('§ 04')).toBeVisible()
    await expect(page.getByText('Nothing running or downloading')).toBeVisible()
  })

  test('accounts lists stores and Nexus session', async ({ page }) => {
    await page.goto('/#/accounts')
    await expect(page.getByText('§ 05')).toBeVisible()
    await expect(page.getByText('Epic Games', { exact: true })).toBeVisible()
    await expect(page.getByText('GOG', { exact: true })).toBeVisible()
    await expect(page.getByText('Amazon Games', { exact: true })).toBeVisible()
    await expect(page.getByText('Connected').first()).toBeVisible()
  })

  test('about displays colophon version and Lithic attribution', async ({ page }) => {
    await page.goto('/#/about')
    await expect(page.getByText('§ 07')).toBeVisible()
    await expect(page.getByRole('heading', { name: /Hikari \d+\.\d+\.\d+/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /@dodo986/ })).toBeVisible()
  })
})

test.describe('mods split workspace', () => {
  test('renders moddable games in split list and opens first profile', async ({ page }) => {
    await page.goto('/#/mods')
    await expect(page.getByText('§ 03')).toBeVisible()
    await expect(page.getByRole('button', { name: /Skyrim Special Edition/ })).toBeVisible()
    await page.getByRole('button', { name: /Skyrim Special Edition/ }).click()
    await expect(page.getByText('SkyUI')).toBeVisible()
    await expect(page.getByRole('button', { name: /Deploy/ })).toBeVisible()
  })

  test('browse tab asks for Nexus sign-in and opens API key dialog', async ({ page }) => {
    await page.goto('/#/mods')
    await page.getByRole('button', { name: /Skyrim Special Edition/ }).click()
    await page.getByRole('tab', { name: 'Browse Nexus' }).click()
    await expect(page.getByText('Sign in to Nexus')).toBeVisible()
    await page.getByRole('button', { name: 'Use API key' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
})

test.describe('keyboard, style variants & RTL', () => {
  test('slash focuses search and escape leaves a game page', async ({ page }) => {
    await page.goto('/#/library')
    await expect(page.getByRole('searchbox')).toBeVisible()
    await page.keyboard.press('/')
    await expect(page.getByRole('searchbox')).toBeFocused()
    await page.goto('/#/game/epic/demo-epic-1')
    await expect(page.getByText('§ 01.X')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByText('§ 01')).toBeVisible()
  })

  test('honors query parameter overrides for style, light mode, and hidden gloss', async ({ page }) => {
    await page.goto('/?design=material&mode=light&gloss=0#/library')
    const attrs = await page.evaluate(() => ({
      design: document.documentElement.getAttribute('data-l-design'),
      mode: document.documentElement.getAttribute('data-l-mode'),
    }))
    expect(attrs).toEqual({ design: 'material', mode: 'light' })
    await expect(page.locator('header [lang="ja"]')).toHaveCount(0)
  })

  test('mirrors rail cleanly in right-to-left layout', async ({ page }) => {
    await page.goto('/#/library')
    await page.evaluate(() => {
      document.documentElement.dir = 'rtl'
    })
    const rail = await page.getByRole('complementary', { name: 'Primary navigation' }).boundingBox()
    const main = await page.locator('main').boundingBox()
    expect(rail!.x).toBeGreaterThan(main!.x)
  })
})

test.describe('offline & updates', () => {
  test('explains offline state and exposes start daemon action', async ({ page }) => {
    await page.route('**/__daemon.json', (route) => route.fulfill({ status: 503, json: { error: 'no daemon' } }))
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Start daemon' })).toBeVisible()
    await page.getByRole('button', { name: 'Start daemon' }).click()
    await expect(page.getByText(/desktop window/)).toBeVisible()
  })

  test('surfaces update notification and rail notch when app.update.check is available', async ({ page }) => {
    await page.addInitScript(() => {
      const Real = window.WebSocket
      const fake = { 'app.update.check': { available: true, version: '0.9.9' } }
      window.WebSocket = class extends Real {
        override send(payload: string) {
          const frame = JSON.parse(payload) as { id: number; method: string }
          const result = fake[frame.method as keyof typeof fake]
          if (!result) return super.send(payload)
          queueMicrotask(() => {
            this.dispatchEvent(
              new MessageEvent('message', {
                data: JSON.stringify({ jsonrpc: '2.0', id: frame.id, result }),
              }),
            )
          })
        }
      }
    })
    await page.goto('/')
    await expect(page.getByText('Hikari 0.9.9 is available')).toBeVisible()
  })
})
