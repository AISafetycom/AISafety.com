import { expect, test, type BrowserContext, type Page } from '@playwright/test'

// The promise on /privacy: with analytics switched off, Matomo gets nothing.
//
// Matomo loads only on the live site's hostnames, so these tests open the local
// build under that name: the browser is told that aisafety.com is this machine.
// Everything meant for Matomo or for our own analytics is answered here, so
// nothing leaves the machine and nothing is counted.

test.use({
  launchOptions: {
    args: ['--host-resolver-rules=MAP aisafety.com 127.0.0.1'],
  },
})

/** Pages with a form are the ones that leaked: matomo.js reports forms by
 *  itself, even with no page view sent. */
const PAGES = ['/', '/funding', '/newsletter/updates']

const asLiveSite = (path: string, baseURL?: string) => {
  const url = new URL(path, baseURL)
  url.hostname = 'aisafety.com'
  return url.href
}

/** Answer Matomo and first-party analytics locally, and list what was asked
 *  of Matomo. The stand-in script is empty, so window._paq stays a plain list
 *  of what the site told Matomo to do. */
async function interceptAnalytics(context: BrowserContext): Promise<string[]> {
  const matomo: string[] = []
  await context.route(/matomo\.cloud/, route => {
    matomo.push(route.request().url())
    return route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: '',
    })
  })
  await context.route(/\/api\/(track|recordings)/, route =>
    route.fulfill({ status: 204 })
  )
  return matomo
}

const matomoCommands = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { _paq?: unknown[][] })._paq ?? []).map(c => c[0])
  )

test.describe('Matomo opt-out', () => {
  for (const path of PAGES) {
    test(`${path} loads Matomo only with analytics on`, async ({
      context,
      page,
      baseURL,
    }) => {
      const matomo = await interceptAnalytics(context)

      await page.goto(asLiveSite(path, baseURL))
      await expect.poll(() => matomo).toEqual([expect.stringMatching(/\.js$/)])
      expect(await matomoCommands(page)).toContain('trackPageView')

      await page.evaluate(() =>
        localStorage.setItem('aisafety_no_track', new Date().toISOString())
      )
      matomo.length = 0
      await page.goto(asLiveSite(path, baseURL))
      await page.waitForLoadState('load')
      await page.waitForTimeout(1500)
      expect(matomo).toEqual([])
      expect(await matomoCommands(page)).toEqual([])
    })
  }

  test('switching analytics off silences Matomo in every open tab', async ({
    context,
    page,
    baseURL,
  }) => {
    await interceptAnalytics(context)
    await page.goto(asLiveSite('/funding', baseURL))
    await expect.poll(() => matomoCommands(page)).toContain('trackPageView')

    const privacy = await context.newPage()
    await privacy.goto(asLiveSite('/privacy', baseURL))
    await expect.poll(() => matomoCommands(privacy)).toContain('trackPageView')
    expect(await matomoCommands(privacy)).not.toContain('requireConsent')

    await privacy
      .getByRole('button', { name: 'Turn off analytics in this browser' })
      .click()
    await expect.poll(() => matomoCommands(privacy)).toContain('requireConsent')
    await expect.poll(() => matomoCommands(page)).toContain('requireConsent')
  })
})
