/** The web address someone typed, with https:// put in front when they left it
 *  out, or null when it isn't one. */
export function parseLink(text: string): URL | null {
  const typed = text.trim()
  if (!typed || /\s/.test(typed)) return null
  const full = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`
  let url: URL
  try {
    url = new URL(full)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  // A name with a dot in it, and no login ("https://user:pass@…").
  if (!/^[^.]+(\.[^.]+)+$/.test(url.hostname)) return null
  if (url.username || url.password) return null
  return url
}
