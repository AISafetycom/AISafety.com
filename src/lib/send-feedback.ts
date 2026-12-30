import type { Submission } from '@/lib/site-feedback'

/** Sends a correction, feedback or message from the browser, and says how it
 *  went: 'limited' = too many from this connection in an hour. */
export async function sendFeedback(
  submission: Submission & { website: string }
): Promise<'sent' | 'limited' | 'error'> {
  try {
    const res = await fetch('/api/site-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
    })
    if (res.ok) return 'sent'
    return res.status === 429 ? 'limited' : 'error'
  } catch {
    // Offline, or the request was cut off. The form tells the visitor.
    return 'error'
  }
}
