// Sends one thing to Airtable for a visitor who is waiting. Airtable takes five
// requests a second for the whole base, and a rebuild of the site uses them all
// for a while: it then answers 429 to everyone for up to 30 seconds. So a 429 is
// tried again until that's over. Nothing else is: after any other failure the
// row may have been saved, and a second try would make a second one.

const WAITS_MS = [2_000, 5_000, 10_000, 15_000]

export async function postToAirtable(
  url: string,
  body: unknown,
  timeoutMs: number
): Promise<Response> {
  for (let tries = 0; ; tries++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    })
    if (res.status !== 429 || tries === WAITS_MS.length) return res
    await new Promise(resolve => setTimeout(resolve, WAITS_MS[tries]))
  }
}
