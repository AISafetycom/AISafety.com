// "Change a listing" (change-request.ts has the picture): the few names the
// public pages' loader needs. Kept apart, with no imports, so the loader
// adds next to nothing to what visitors download.

/** A browser that has opened the Queue as someone who works it carries this
 *  cookie, readable by the page's script. It only decides whether a public
 *  page fetches the tool's code; the route checks the session itself. */
export const CHANGE_TOOL_COOKIE = 'aisafety_change_tool'

/** How a browser with a mouse keeps "right-click opens the form" on. */
export const CHANGE_TOOL_ON_KEY = 'aisafety_change_tool_on'

/** The pages whose cards the tool works on: the listing pages the Queue
 *  takes changes for. /jobs is a feed, so it is not one. */
export const CHANGE_PAGES: readonly string[] = [
  '/events',
  '/training',
  '/map',
  '/communities',
  '/self-study',
  '/funding',
  '/media-channels',
  '/advisors',
  '/founders',
]

/** Whether this browser carries the cookie. */
export function hasChangeToolCookie(cookie: string): boolean {
  return cookie.split('; ').includes(`${CHANGE_TOOL_COOKIE}=1`)
}

/** What the Queue page says over the words of a request filed with
 *  "Change a listing", naming the teammate the site's own note names
 *  (change-filed.ts), never the row's words. */
export function filedHeading(by: string): string {
  return `Filed with “Change a listing” · by ${by}`
}
