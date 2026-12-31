import { expect, test } from '@playwright/test'

// iPhones zoom the page in when someone taps a text box, unless the page says
// it can't get any larger (src/lib/ios-zoom.ts). That zoom happens only on a
// real iPhone, so this checks that each browser there is told so, and that a
// page opened inside another app can still be pinched once the box is left.

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const LIMIT = /maximum-scale=1/

/** A form on a page of its own, the newsletter sign-up, a resource page and the
 *  Field map's search. */
const PAGES = ['/feedback', '/suggest', '/newsletter', '/events', '/map']

for (const [name, browser, always] of [
  ['Safari', 'Version/18.0 Mobile/15E148 Safari/604.1', true],
  ['Chrome', 'CriOS/130.0.0.0 Mobile/15E148 Safari/604.1', true],
  ['another app', 'Mobile/15E148', false],
] as const) {
  test.describe(`text boxes on an iPhone in ${name}`, () => {
    test.use({
      userAgent: `${IPHONE} ${browser}`,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })

    for (const path of PAGES) {
      test(`${path} doesn't zoom in on a tap`, async ({ page }) => {
        await page.goto(path, { waitUntil: 'networkidle' })
        const viewport = page.locator('meta[name="viewport"]')
        const box = page
          .locator(
            'main input:is([type="text"], [type="email"], [type="search"]):visible, main textarea:visible'
          )
          .first()

        await box.focus()
        await expect(viewport).toHaveAttribute('content', LIMIT)

        await box.blur()
        if (always) await expect(viewport).toHaveAttribute('content', LIMIT)
        else await expect(viewport).not.toHaveAttribute('content', LIMIT)
      })
    }
  })
}

test('in another app, pinching works again once a text box in use is gone', async ({
  browser,
}) => {
  const page = await browser.newPage({
    userAgent: `${IPHONE} Mobile/15E148`,
    viewport: { width: 390, height: 844 },
  })
  await page.goto('/newsletter', { waitUntil: 'networkidle' })
  const viewport = page.locator('meta[name="viewport"]')
  const box = page.locator('main input[type="email"]').first()
  await box.focus()
  await expect(viewport).toHaveAttribute('content', LIMIT)

  // The sign-up swaps its box for a thank-you line. An iPhone doesn't say the
  // box was left when that happens, though this test's browser would.
  await page.evaluate(() =>
    window.addEventListener('focusout', e => e.stopImmediatePropagation(), true)
  )
  await box.evaluate(el => el.remove())
  await expect(viewport).not.toHaveAttribute('content', LIMIT)
  await page.close()
})
