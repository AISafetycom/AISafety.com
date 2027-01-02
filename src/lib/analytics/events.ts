// First-party analytics event store (server-side only).
//
// Two backends, chosen automatically at runtime:
//   • Production: Upstash Redis — the same instance the chatbot rate-limiter
//     already uses. Events are stored in one list per calendar month
//     (aisafety:analytics:events:2026-07, …), newest first, with a sorted set
//     indexing which months exist. Nothing is ever deleted: a dashboard query
//     reads only the months its date range touches, so reads stay fast and
//     bounded no matter how much history accumulates. (The store originally
//     kept a single list capped at 5,000 events, which silently deleted
//     everything older than ~10 days — including all of 20–30 June 2026, the
//     first stretch after launch. The migrate endpoint copied that list's
//     survivors into their month lists on 10 July 2026.)
//   • Local dev: an append-only NDJSON file under .analytics-dev/ so the whole
//     loop works on a laptop without touching production data. A dev server
//     writes there even with the Redis env vars set, and a preview deployment
//     records nothing (see writesSharedStore).
//
// Aggregation happens per-query in JS over the raw events: this keeps storage
// simple, makes the dashboard fully date-range aware (every event carries a
// timestamp), and means dev and prod compute identically. If a single month
// ever outgrows a JS aggregation pass we'd add daily rollups on top.

import { Redis } from '@upstash/redis'
import { Ratelimit } from '@upstash/ratelimit'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { displayFilterGroup, displayFilterValue } from '@/lib/filter-tracking'
import { SIGN_OF_LIFE, splitRobots, type RobotProof } from './robots'
import {
  cleanUrl,
  quickHost,
  labelMatches,
  matchesNorm,
  normText,
  spreadsTo,
  rowHash,
  rowKey,
  stripIdPrefix,
  type MatchReason,
  type OrgSpec,
} from './org-lookup'
import {
  bucketsOf,
  countPer,
  eventsIn,
  peopleIn,
  peoplePer,
  instantsPer,
  previousWindow,
  trendFrame,
  visitStarts,
  weeklyOf,
  within,
  type TrendFrame,
  type TrendMetric,
  type TrendWindow,
} from './trends'

export interface AnalyticsEvent {
  /** Event kind, e.g. 'listing_click'. Must be in ALLOWED_EVENT_TYPES, or
   *  be one the server records itself (NEWSLETTER_COPY_VIEW). */
  type: string
  /** Resource page the event came from, e.g. 'Funding'. */
  page?: string
  /** Airtable record id of the listing, when known — the stable join key back
   *  to the source record (names and urls can change; the id doesn't). */
  listingId?: string
  /** Human-readable label for dashboards, e.g. the listing name. */
  label?: string
  /** The slot the listing occupied when it was clicked — 'F1'/'F2' for the two
   *  featured cards, otherwise its number in the list ('1', '2', …). Stamped at
   *  click time so it survives later reordering; absent on pre-feature clicks. */
  position?: string
  /** Where on the page the click came from. Only set to 'map' on the two pages
   *  with a map (Map, Communities) when the click is on the map itself; every
   *  other click (cards, featured cards) is left unset and treated as a card.
   *  Search events reuse it: on search_open it's how the modal was opened
   *  ('button' | 'cmd-k' | 'slash'); on search_query, the active type filter;
   *  on search_click, the clicked result's type ('job', 'funder', …). On
   *  map_search_open it's how the map's box was opened ('button' | 'cmd-f'). */
  source?: string
  /** The map-area dimension — the listing's first category, stamped on
   *  Map-page clicks and hovers so the dashboard can slice the map by area. */
  area?: string
  /** Site-search and map-search events: the query text as typed — the
   *  subject of a search_query / map_search_query, and on a search_click /
   *  map_search_pick the query that produced the result. */
  query?: string
  /** search_query / map_search_query only: how many results the query
   *  returned. 0 means the visitor searched for something the site (or the
   *  map) has nothing for. */
  results?: number
  /** Destination / relevant URL. */
  url?: string
  /** Referrer path, if available. */
  ref?: string
  /** Anonymous per-browser id, for unique-user counts. */
  vid?: string
  /** ISO timestamp, set server-side — never trust the client clock. */
  ts: string
  /** Proof that the browser is a robot, worked out server-side. Unset for
   *  everyone else, and for every event from before it was recorded. A visitor
   *  with it is left out of the counts only when nothing shows a person
   *  (splitRobots in robots.ts). */
  robot?: RobotProof
}

/** Event kinds we accept. Add a kind here when wiring up a new tracked action;
 *  the public endpoint rejects anything not in this set, which bounds what an
 *  abusive caller can write. */
export const ALLOWED_EVENT_TYPES = new Set<string>([
  'page_view',
  'listing_click',
  // A visitor resting on a map listing (Map, Communities): a 500 ms cursor
  // dwell on desktop, or the tap that opens the tooltip on mobile.
  'listing_hover',
  // A visitor turning a filter value on (sidebar checkbox or dropdown option).
  // `source` is the filter group's title, `label` the value picked.
  'filter_apply',
  // A visitor turning a filter value off again (unticking it, removing a city,
  // or moving a range slider back to its full span). Same fields as
  // filter_apply; `label` is the value switched off.
  'filter_remove',
  // A click on a page's contribute buttons: the "Add a …" / "Suggest a
  // correction" rows or an extra action row. `source` slugs the button
  // ('add' | 'correction' | 'extra'), `label` is its visible text.
  'contribute_click',
  // A click on a page's "View data in Airtable" card — data curiosity, not a
  // contribution, so it's its own kind.
  'airtable_view',
  // Map pages (Map, Communities): a click on the button on the map that
  // scrolls down to the listings, and a visitor reaching those listings —
  // fired once per page load when the top of the cards section scrolls into
  // the upper half of the screen, however they got there.
  'cards_button_click',
  'cards_view',
  // A visitor clicking one of a page's tabs (Communities' Online and Local):
  // `label` is the tab switched to. A tab opened from a shared link isn't
  // recorded.
  'view_switch',
  // A submit of the newsletter signup box (Events, Training, Funding, and
  // the newsletters' own pages, Updates' among them). Counts the attempt. Never carries the email address.
  'newsletter_signup',
  // How a submit ended: the boxes sign the reader up on the site, through
  // ActiveCampaign (Events and Training from 8 October 2026, Funding from its
  // move day, Updates from its move in November 2026; before that Funding's
  // box opened Substack and recorded neither). Success = the confirmation email went out; error = the visitor
  // saw an error, `source` saying which (/api/subscribe's reason code,
  // 'network', or 'http_<status>'). Never carry the email address.
  'newsletter_signup_success',
  'newsletter_signup_error',
  // A click on the newsletter signup box outside the email pill, while
  // /funding's box was in Substack mode (the card doubled as a link to the
  // newsletter's own page). No longer sent since the Funding move; kept for
  // the events already recorded.
  'newsletter_view',
  // A click on a newsletter's past issues page (/newsletter/events,
  // /newsletter/training, …): `page` is the newsletter ('Events'), `source`
  // where the link leads ('issue' = an issue's web version, 'feed' = the
  // RSS feed, 'substack' = the Substack archive), `label` the issue's
  // address on an issue click. The pages' own views are page_views.
  'newsletter_archive_click',
  // The newsletters page (/newsletter, `page`) opened from the "Manage
  // subscriptions" link in an issue: `source` says how it went ('ok', or
  // the settings route's reason: 'link_invalid', 'not_found', 'upstream',
  // …, 'network'). Never carries the key or the address.
  'newsletter_settings_open',
  // A save there: `label` the changes ('+funding -training'), `source`
  // 'saved' or the reason it failed.
  'newsletter_settings_save',
  // A link on that page: `label` the newsletter ('events', 'updates'),
  // `source` where it leads ('issues' = its past issues page; 'substack' =
  // the Updates newsletter's Substack, until it moved in November 2026).
  'newsletter_page_click',
  // A click on one of the footer's links ("Help us out" / "Newsletters" /
  // "For press and developers" columns) — mostly outbound, so nothing else
  // records them.
  // `source` is the column heading, `label` the link text, `page` the path
  // the footer was on.
  'footer_click',
  // The press and media page (/media): `source` is what was done ('copy' a
  // boilerplate block, 'download' a logo/screenshot/kit, 'contact' = the
  // press email link, 'jump' = one of the two entry buttons that glide down
  // the page), `label` says which one, `url` the file or mailto.
  'press_action',
  // The menu that appears over text a visitor selects (SelectionMenu):
  // `source` is what happened ('open' = the menu appeared, 'copy', or
  // 'correction' / 'feedback' = that form was opened from it), `page` the
  // path, and, when the text is on a listing's card, `label` the listing's
  // name and `listingId` its record. Never carries the selected text.
  'selection_menu',
  // The site's correction, feedback and contact form (FeedbackPopover):
  // `source` is how far it got ('open', 'sent', or 'error' = sending failed; on
  // a correction since 30 December 2026 also 'no_match' = Send was pressed with
  // a name that no listing has, and 'suggest' = the link to suggest a listing
  // instead was clicked), `label` which form and where it was opened from ('correction/selection',
  // 'feedback/footer', 'correction/contribute', 'correction/map',
  // 'correction/page' = a link in a page's text, 'feedback/chatbot',
  // 'contact/page', 'contact/chatbot' since 11 December 2026, 'feedback/link',
  // 'correction/link' and 'contact/link' = the form's own page, since 30
  // December 2026), `page` the path, and, when
  // the text was on a listing's card, `listingId` its record. Never carries
  // what the visitor typed.
  'feedback_form',
  // The listing suggestion form (/suggest, from December 2026): `source` is how
  // far it got ('open'; 'notice' = it said the listing looks like one already
  // there; 'notice_click' = that one was opened; 'sent'; 'error' = sending
  // failed), `label` the page chosen in it ('Events'), unset while none is, and
  // `listingId` the listing a notice names. Never carries what the visitor
  // typed.
  'suggest_form',
  'chatbot_open',
  // A message sent to the chatbot. `label`, when set, says what else it was:
  // 'dictated' (spoken with the microphone), 'document' (it carried one), or
  // 'dictated, document'. Unset for an ordinary typed message.
  'chatbot_message',
  'chatbot_click',
  // A thumbs up/down on a chatbot reply. `label` is 'up' | 'down', `page`
  // the path the chat was open on. The per-turn detail lives on the
  // conversation row (Ratings field); this is the aggregate signal.
  'chatbot_rating',
  // The chatbot's paperclip: `source` is 'attached' (a document was read and
  // lined up to send) or 'error' (a picked file couldn't be attached),
  // `label` the kind of file ('pdf' | 'docx' | 'text') or the reason it
  // failed, `page` the path. Never the file's name or anything in it.
  'chatbot_attach',
  // The chatbot's microphone: `source` is 'start' (dictation began, `label`
  // saying how: 'button' or 'shortcut', the ⌘D keys) or 'error' (it stopped
  // with a browser error, whose code is in `label`, e.g. 'not-allowed'),
  // `page` the path. Never what was said.
  'chatbot_dictate',
  // The privacy page's analytics switch: the opt-out is the browser's last
  // recorded event, the opt-in its first after coming back.
  'analytics_optout',
  'analytics_optin',
  // Site search: opening the modal, a settled query, and a result click.
  'search_open',
  'search_query',
  'search_click',
  // The Field map's own search box (/map): opening it, a settled query, and
  // a result being picked (the map flies to the listing). Kept apart from the
  // sitewide search_* events — different box, different outcome. Picks carry
  // the listing like a map click does (label, listingId, url, area) plus the
  // result's rank in `position`.
  'map_search_open',
  'map_search_query',
  'map_search_pick',
  // /funding's "Describe your project" box: `source` is 'open' (the cursor
  // first put in the box, once per page load), 'searched' (`results` = how
  // many funders fit, 0 when none did), 'limit' (the day's searches used up)
  // or 'error'. Never carries the description. A click on a funder in the
  // results is a listing_click with the source 'project-filter'.
  'project_filter',
  // The Field map moving to an organization because a chatbot reply showed
  // its card: `label` its title, `url` its link, `listingId` its record id.
  'map_chat_focus',
  // A click on a numbered bubble of merged pins on the /communities map,
  // which zooms in to split it. `label` is how many pins it held.
  'map_cluster_click',
  // The /communities map couldn't start because the browser gave Mapbox no
  // WebGL (switched off, or a blocked graphics card), so the page showed its
  // cards with a note where the map would be. `page` is 'Communities'.
  'map_unavailable',
  // The global nav's +N pill (the pages that don't fit the bar) opening its
  // menu. `source` is how: 'hover' (mouse/trackpad) or 'tap' (touch screens);
  // `page` the path it happened on. One per closed→open transition.
  'nav_overflow_open',
  // The callcongress.ai bar above the menu, shown only to visitors in the
  // USA (CallBanner): `source` is what happened ('view' = it was shown, once
  // per browser session; 'click' = the callcongress.ai button; 'close' = the
  // ×, which hides it for good in that browser), `page` the path, `url` the
  // link on a click.
  'call_banner',
  // A person at a browser that could be taken for a robot, sent only by those
  // (src/lib/sign-of-life.ts). It never reaches a count or the activity feed
  // (splitRobots).
  SIGN_OF_LIFE,
])

/** The pages whose header carries the newsletter signup box: the resource
 *  pages by name, the newsletters' past issues pages by path (their submits
 *  are recorded under it). */
const NEWSLETTER_BOX_PAGES = [
  'Events',
  'Training',
  'Funding',
  '/newsletter/events',
  '/newsletter/training',
  '/newsletter/updates',
  '/newsletter',
]

/** Dashboard labels for newsletter_signup_error's reason (`source`). */
const NEWSLETTER_ERROR_LABEL: Record<string, string> = {
  already_subscribed: 'Already subscribed (nothing sent)',
  invalid_email: 'Email address not accepted',
  upstream: 'ActiveCampaign problem',
  rate_limited: 'Too many signups from one network',
  daily_cap: 'Daily signup limit reached',
  not_configured: 'Signup not set up yet',
  network: "Couldn't reach the site",
  unknown_newsletter: 'Unknown newsletter',
  bad_request: 'Malformed request',
}

/** Dashboard labels for how the +N menu was opened (nav_overflow_open.source). */
const NAV_OVERFLOW_OPEN_LABEL: Record<string, string> = {
  hover: 'Hover',
  tap: 'Tap',
}

/** Dashboard rows for the callcongress.ai banner (call_banner.source). */
const CALL_BANNER_LABEL: Record<string, string> = {
  view: 'Saw it',
  click: 'Clicked through',
  close: 'Closed it',
}
const CALL_BANNER_ORDER = Object.values(CALL_BANNER_LABEL)

/** Dashboard rows for the listing suggestion form (suggest_form.source), in the
 *  order they happen. */
const SUGGEST_FORM_LABEL: Record<string, string> = {
  open: 'Opened it',
  notice: 'Told it may be listed already',
  notice_click: 'Opened that listing',
  sent: 'Sent a suggestion',
  error: "Couldn't send it",
}
const SUGGEST_FORM_ORDER = Object.values(SUGGEST_FORM_LABEL)

/** Dashboard labels for what a press-page click did (press_action.source):
 *  the same four words Matomo records as the event's action, so the two
 *  read side by side. */
const PRESS_ACTION_LABEL: Record<string, string> = {
  copy: 'Copy',
  download: 'Download',
  contact: 'Contact',
  jump: 'Jump',
}

// ─── Redis backend ───────────────────────────────────────────────────────────

// The Vercel-Upstash Marketplace integration provisions KV_REST_API_URL /
// KV_REST_API_TOKEN; also accept the upstream UPSTASH_REDIS_REST_* names. Same
// fallback chain the rate-limiter uses, so we hit the same database.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN

const store =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null
// The dashboard's bulk reads get their own client with auto-pipelining off.
// @upstash/redis otherwise batches commands issued together into ONE HTTP
// call, so parallel slice reads would come back as a single oversized
// response — the very thing READ_CHUNK exists to prevent. Responses come as
// plain JSON rather than the client's default base64: events are our own
// JSON text, never binary, and skipping the extra layer cuts a month read's
// download by a seventh and its decoding by about a third.
const bulkStore =
  restUrl && restToken
    ? new Redis({
        url: restUrl,
        token: restToken,
        enableAutoPipelining: false,
        responseEncoding: false,
      })
    : null

/** Whether this copy of the site adds events to the shared store. Vercel gives
 *  the Upstash keys to Preview and Development as well as Production, so until
 *  13 October 2026 every visit to a preview deployment counted as a real
 *  visitor on /admin/analytics. A preview now records nothing (its disk is
 *  read-only, so there's no file to fall back to), and a dev server keeps to
 *  its own file even with the keys pulled into .env.local. Unlike the
 *  newsletter's checks this fails open: a production server that somehow lacks
 *  VERCEL_ENV still records, since losing real visitors is the worse mistake. */
export function writesSharedStore(): boolean {
  const env = process.env.VERCEL_ENV
  if (env === 'preview' || env === 'development') return false
  return process.env.NODE_ENV !== 'development'
}

const trackLimiter = store
  ? new Ratelimit({
      redis: store,
      // Generous for real clicking; bounds scripted abuse. ~40 events / 10s / IP.
      limiter: Ratelimit.slidingWindow(40, '10 s'),
      analytics: false,
      prefix: 'aisafety:analytics:rl',
    })
  : null

// One list of raw events per calendar month (newest first), plus a sorted set
// naming the months that exist so reads never have to scan the keyspace.
const MONTH_KEY_PREFIX = 'aisafety:analytics:events:' // + 'YYYY-MM'
const MONTHS_KEY = 'aisafety:analytics:months'
// The original single-list store, retired 10 Jul 2026. Its contents were copied
// into the month lists by migrateLegacyEvents(); the key itself is left in
// place so a rolled-back deployment still finds its data.
const LEGACY_EVENTS_KEY = 'aisafety:analytics:events'
const MIGRATED_KEY = 'aisafety:analytics:legacy-migrated'
// When each visitor was first seen: a hash of visitor id → epoch ms of the
// earliest event we hold for that browser, any type. Written with every event
// (HSETNX, so the first write sticks) and filled in for pre-existing visitors
// by backfillFirstSeen(). It exists so the dashboard can tell returning
// visitors from new ones without re-reading every stored month on every load —
// one HMGET over the range's visitors instead. Grows by one ~50-byte entry per
// new browser (bots included), i.e. a small fraction of the month lists.
const FIRST_SEEN_KEY = 'aisafety:analytics:first-seen'
// Marker set once backfillFirstSeen() has run; until then first-seen only
// covers visitors seen since the feature deployed, and the dashboard says so.
const FIRST_SEEN_BACKFILLED_KEY = 'aisafety:analytics:first-seen-backfilled'
// Visitor ids per HMGET when looking up first-seen timestamps; a full
// pipeline of these stays well under Upstash's response-size limits.
const FIRST_SEEN_CHUNK = 1000
// Month lists have no size cap: events are never deleted automatically. (Until
// 28 September 2026 a per-month backstop trimmed a month's OLDEST events once
// it passed 150k, later 300k — in an attack that throws away real visitors'
// data and keeps the junk, so it went.) Storage isn't the constraint: the
// database (shared with the chatbot rate limiter) is on Upstash's Pay As You
// Go plan with a 10 GB data size limit, ~33M events, while organic traffic
// runs ~145k events (~45 MB) a month as of September 2026. The per-IP rate
// limit bounds each scripted abuser to ~350k events a day; junk from an attack
// is cleaned up afterwards by hand. The practical limit is the dashboard,
// which reads every event in its range, so a flood makes it slow until then.
//
// The dashboard warns when the newest month already holds more than this many
// times the whole previous month — a flood worth checking, or real growth
// worth knowing about. Relative, so it needs no raising as traffic grows.
const HIGH_TRAFFIC_RATIO = 2
// Month lists are read in slices of this many events, each slice as its OWN
// REST request (a pipeline wouldn't help — the client sends a pipeline as one
// HTTP call whose single response would still carry everything), so no
// response can outgrow Upstash's response-size limits, however big a month
// gets. ~300-byte events make a full slice ~1.5 MB.
const READ_CHUNK = 5000
// Slices read at once. Each is its own ~1.5 MB request, so this bounds what's
// in flight while cutting the wait for a full month roughly fourfold.
const PARALLEL_SLICES = 4

// ─── Month cache ─────────────────────────────────────────────────────────────
// Each server instance keeps the month lists it has read, parsed, between
// dashboard loads. A click then downloads only the events that arrived since
// the last load, instead of every event in the range again (for 30 days in
// September 2026, about 50 requests of 1.5 MB on every click). Writes only
// ever prepend, so the cached copy is still the list's tail: a month that grew
// from n to len events gained exactly tail offsets [n, len). The copy is
// dropped and the month read afresh when that doesn't hold — the list shrank,
// or the event at tail offset n-1 isn't the newest one held (a hand cleanup
// removed or rewrote events).
interface CachedMonth {
  len: number
  /** Newest first. Shared by every request, so never mutated. */
  events: AnalyticsEvent[]
}
const monthCache = new Map<string, CachedMonth>()
// About 450 bytes per event in memory, so ~270 MB: a bit over three months at
// September 2026 traffic. Past it the oldest months drop out and are read
// again when a range needs them.
const MONTH_CACHE_MAX_EVENTS = 600_000
// Reads under way, by month and length, so a burst of clicks shares one
// download instead of each request fetching (and holding) its own copy.
const monthReads = new Map<string, Promise<AnalyticsEvent[]>>()

/** 'YYYY-MM' (UTC) an event belongs to, from its server-stamped timestamp. */
function monthOf(ts: string): string | null {
  return /^\d{4}-\d{2}/.test(ts) ? ts.slice(0, 7) : null
}

/** Numeric sort score for a 'YYYY-MM' month, e.g. '2026-07' → 202607. */
function monthScore(month: string): number {
  return Number(month.replace('-', ''))
}

/** Epoch-ms bounds [start, end) of a 'YYYY-MM' month, in UTC. */
function monthBounds(month: string): { startMs: number; endMs: number } {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  return {
    startMs: Date.UTC(y, m - 1, 1),
    endMs: Date.UTC(y, m, 1), // Date.UTC rolls month 12 into January
  }
}

/** The stored months (ascending) whose lists could hold events in the range.
 *  Purely a read optimisation — the per-event date filter in aggregate() is
 *  what actually enforces the bounds. */
function monthsInRange(months: string[], range: DateRange): string[] {
  return months.filter(m => {
    const b = monthBounds(m)
    if (range.startMs != null && b.endMs <= range.startMs) return false
    if (range.endMs != null && b.startMs > range.endMs) return false
    return true
  })
}

/** The stored months a range touches (ascending), and the one after them: a
 *  visitor with one quiet page at the end of a month may show there that
 *  they're a person (splitRobots). The last complete month's figures are kept
 *  for good, so they need it most. */
export function withNextMonth(months: string[], range: DateRange): string[] {
  const touched = monthsInRange(months, range)
  if (touched.length === 0) return touched
  const next = months[months.indexOf(touched[touched.length - 1]) + 1]
  return next ? [...touched, next] : touched
}

// ─── Local-file backend (dev only) ───────────────────────────────────────────

const DEV_DIR = path.join(process.cwd(), '.analytics-dev')
const DEV_FILE = path.join(DEV_DIR, 'events.ndjson')

async function writeDevEvent(e: AnalyticsEvent): Promise<void> {
  await fs.mkdir(DEV_DIR, { recursive: true })
  await fs.appendFile(DEV_FILE, JSON.stringify(e) + '\n', 'utf8')
}

/** Dev events, newest first (file is appended oldest-first, so reverse). */
async function readDevEvents(): Promise<AnalyticsEvent[]> {
  let raw: string
  try {
    raw = await fs.readFile(DEV_FILE, 'utf8')
  } catch {
    return [] // file not created yet — no events recorded so far
  }
  const out: AnalyticsEvent[] = []
  for (const line of raw.split('\n')) {
    if (!line) continue
    try {
      out.push(JSON.parse(line) as AnalyticsEvent)
    } catch {
      console.warn('[analytics] skipping malformed dev-log line')
    }
  }
  return out.reverse()
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Whether to accept another event from this IP right now. Fails open (returns
 *  true) when Redis is unavailable, so dev and a Redis outage don't drop data.
 *  A copy that doesn't write to the shared store doesn't touch it here either. */
export async function allowTrack(ip: string): Promise<boolean> {
  if (!trackLimiter || !writesSharedStore()) return true
  try {
    const { success } = await trackLimiter.limit(ip)
    return success
  } catch (err) {
    console.warn(
      `[analytics] rate-limit check failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return true
  }
}

/** Month-registry and first-seen writes this server instance has already sent.
 *  Both are idempotent (zadd with a fixed score / hsetnx), so these caches only
 *  skip re-sending them with every event — half the write commands at steady
 *  state. A fresh instance simply sends each once more; entries are added only
 *  after the pipeline succeeds, so a failed write is retried by the next event.
 *  The vid cache is cleared at a cap to keep instance memory flat. */
const registeredMonths = new Set<string>()
const firstSeenWritten = new Set<string>()
const FIRST_SEEN_CACHE_CAP = 50_000

/** Record one event. Never throws to the caller — a failed analytics write must
 *  not break the user's request (it is fired via after() from the route). */
export async function recordEvent(
  event: AnalyticsEvent,
  {
    /** false for a `vid` that isn't a browser's own id (a server-side
     *  count's daily hash): it never goes into the first-seen record, which
     *  tells returning visitors from new ones. */
    firstSeen = true,
  }: { firstSeen?: boolean } = {}
): Promise<void> {
  try {
    // A preview deployment keeps nothing (see writesSharedStore).
    if (process.env.VERCEL_ENV === 'preview') return
    if (store && writesSharedStore()) {
      const month = monthOf(event.ts)
      if (!month) {
        console.warn(
          `[analytics] dropping event with bad timestamp: ${event.ts}`
        )
        return
      }
      const vid = event.vid
      const p = store.pipeline()
      p.lpush(MONTH_KEY_PREFIX + month, event) // upstash serializes to JSON
      const registerMonth = !registeredMonths.has(month)
      if (registerMonth) {
        p.zadd(MONTHS_KEY, { score: monthScore(month), member: month })
      }
      // First time we see this browser? Remember when. NX keeps the earliest.
      const writeFirstSeen = firstSeen && !!vid && !firstSeenWritten.has(vid)
      if (writeFirstSeen) p.hsetnx(FIRST_SEEN_KEY, vid, Date.parse(event.ts))
      await p.exec()
      if (registerMonth) registeredMonths.add(month)
      if (writeFirstSeen) {
        if (firstSeenWritten.size >= FIRST_SEEN_CACHE_CAP)
          firstSeenWritten.clear()
        firstSeenWritten.add(vid)
      }
      return
    }
    // Local dev, or no Redis configured: the on-disk log.
    await writeDevEvent(event)
  } catch (err) {
    console.warn(
      `[analytics] event write failed: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export interface Counted {
  name: string
  count: number
}

export interface ListingRow extends Counted {
  /** Lowest–highest slot this listing was clicked at during the period (e.g.
   *  'F1', '2', '4–8'), from positions stamped at click time. Undefined when
   *  none of its clicks in range carry a recorded position. */
  position?: string
  /** A representative destination url (most recent click) — lets the dashboard
   *  show a favicon for pages whose listings have no Airtable logo. */
  url?: string
  /** Airtable record id, from the most recent event in range that carried one
   *  — the stable join key back to the source record. */
  listingId?: string
  /** The listing's first category (the map-area dimension), from the most
   *  recent event in range that carried one. Map-page rows only. */
  area?: string
}

export interface OverallListingRow extends Counted {
  /** The resource page this listing belongs to (e.g. 'Funding'), so the
   *  site-wide leaderboard can show which page each top listing came from. */
  page?: string
  /** A representative destination url (most recent click), for the favicon. */
  url?: string
}

export interface DateRange {
  /** Inclusive lower bound in epoch ms, or null for no lower bound. */
  startMs: number | null
  /** Inclusive upper bound in epoch ms, or null for no upper bound. */
  endMs: number | null
}

export interface ChatbotFunnel {
  /** Unique users who opened the chatbot. */
  opened: number
  /** Unique users who sent it a message. */
  typed: number
  /** Unique users who clicked a result it surfaced. */
  clicked: number
  /** Unique users who attached a document to a message. Not a funnel stage:
   *  shown beside the funnel. */
  attached: number
  /** Unique users who started dictating. Likewise. */
  dictationStarted: number
  /** Unique users who sent a message they had dictated (some or all of). */
  dictatedSent: number
}

/** A clicked-out destination (from chatbot replies or search results). `name`
 *  is the link's visible text when the click carried one, otherwise the raw
 *  url (the dashboard prettifies it). */
export interface ClickDestination extends Counted {
  /** Destination url — for the favicon and link in the dashboard table. */
  url?: string
  /** Search rows only: the clicked result's search type ('job', 'funder', …),
   *  from the most recent click that recorded one — so the dashboard can show
   *  the resource page the result belongs to. Absent on clicks from before
   *  the type was tracked (the dashboard falls back to matching the url
   *  against the live search index). */
  resultType?: string
}

export interface ChatbotPanelData {
  /** Opens bucketed by the page they happened on ('/funding', '/map', …).
   *  Older opens carry no explicit page, so it's recovered from the beacon's
   *  referer; opens where neither is known fall into 'Unknown'. */
  opensByPage: Counted[]
  /** "% of visitors" per page: distinct visitors who opened the chat there vs
   *  the page's distinct page-view visitors — keyed by the same paths
   *  opensByPage uses. */
  openShareByPage: VisitorShare[]
  /** The Total row's share: distinct visitors who opened the chat anywhere vs
   *  distinct visitors site-wide. */
  siteOpenShare: VisitorShare
  /** Listings and links visitors clicked inside chatbot replies, busiest
   *  first. */
  destinations: ClickDestination[]
  /** Whether people who tried the chatbot came back and used it again. */
  repeatUse: ChatbotRepeatUse
}

/** Repeat use among visitors who sent the chatbot a message in range. Always
 *  unique users; visitors with no id (private browsing) can't be followed
 *  across visits, so they're left out. */
export interface ChatbotRepeatUse {
  /** Visitors who sent the chatbot at least one message. */
  tried: number
  /** Of those, visitors with any later visit to the site after the visit
   *  they first messaged it in. */
  cameBack: number
  /** Of those, visitors who messaged the chatbot again on a later visit. */
  usedAgain: number
}

export interface SearchPanelData {
  /** Unique users at each step of using site search. */
  funnel: {
    opened: number
    searched: number
    clicked: number
  }
  /** How search gets opened: the nav button, ⌘K, or the / key. */
  openMethods: Counted[]
  /** The pages visitors were on when they opened search (site page names). */
  opensByPage: Counted[]
  /** "% of visitors" per page: distinct visitors who opened search there vs
   *  the page's distinct page-view visitors — keyed by the same site page
   *  names opensByPage uses. */
  openShareByPage: VisitorShare[]
  /** The Total row's share: distinct visitors who opened search anywhere vs
   *  distinct visitors site-wide. */
  siteOpenShare: VisitorShare
  /** What people search for, busiest first (lowercased so casings group). */
  topQueries: Counted[]
  /** Searches that returned nothing — what visitors looked for and the site
   *  couldn't answer. A subset of topQueries. */
  noResultQueries: Counted[]
  /** The results visitors clicked out of search, busiest first. */
  destinations: ClickDestination[]
}

export interface MapSearchPanelData {
  /** Unique users at each step of using the map's search box. */
  funnel: {
    opened: number
    searched: number
    picked: number
  }
  /** Distinct visitors who opened the map search vs the Map page's distinct
   *  visitors. Null when the Map page isn't selected. */
  openShare: VisitorShare | null
  /** How the box gets opened: its button, or ⌘F over the map. */
  openMethods: Counted[]
  /** What people search the map for, busiest first (lowercased so casings
   *  group). */
  topQueries: Counted[]
  /** Map searches that matched nothing. A subset of topQueries. */
  noResultQueries: Counted[]
  /** The listings picked from the results, busiest first, each with the rank
   *  range it was picked at (1 = the top result). */
  picked: ListingRow[]
}

/** /funding's "Describe your project" box. */
export interface ProjectFilterPanelData {
  /** Unique users at each step. */
  funnel: {
    opened: number
    searched: number
    clicked: number
  }
  /** Distinct visitors who opened it vs the Funding page's distinct visitors.
   *  Null when the Funding page isn't selected. */
  openShare: VisitorShare | null
  /** How the searches ended ('Found funders', 'No funders fit', …). */
  outcomes: Counted[]
  /** Documents attached, by kind, and files that couldn't be. */
  documents: Counted[]
}

export interface PressPanelData {
  /** Clicks per action ('Copy', 'Download', 'Contact', 'Jump'), busiest
   *  first. Built from the same clicks as `byItem`, so both add up to the
   *  same total. */
  byAction: Counted[]
  /** Clicks per item, by the event's label ('Copied full boilerplate',
   *  'Downloaded press kit', 'Jumped to the boilerplate', …), busiest
   *  first. */
  byItem: Counted[]
  /** Per action: distinct visitors who did it vs the press page's distinct
   *  visitors. Keyed by the names `byAction` uses. */
  actionShare: VisitorShare[]
  /** The Total row's share: distinct visitors who did any of them vs the
   *  press page's distinct visitors. */
  anyShare: VisitorShare
}

export interface VisitsData {
  /** Page views bucketed by page, busiest first — visitors or raw views,
   *  depending on the dashboard's count mode. */
  byPage: Counted[]
  /** Raw page views in range. */
  totalViews: number
  /** Distinct visitors among the page views in range. */
  uniqueVisitors: number
  /** Browsing sessions: one visitor's page views separated by 30+ minutes of
   *  inactivity count as separate visits (the definition Matomo uses too). */
  visitCount: number
  /** The range's visitors split by whether they've been here more than once.
   *  Returning = had a visit before this period (any event we hold for the
   *  browser predates the range) OR made two or more visits within it (sessions
   *  of any activity, 30+ minutes apart); new = one visit so far, their first.
   *  The two sum to `uniqueVisitors`; visitors with no id (private browsing)
   *  can't have a history, so they count as new. Over "All time" nothing
   *  predates the range, so returning is simply every visitor who came back at
   *  least once. */
  newVisitors: number
  returningVisitors: number
  /** Per page: the page's distinct visitors who are returning (by the
   *  site-wide definition above — they've visited the SITE before, not
   *  necessarily this page) against the page's distinct visitors. */
  returningShareByPage: VisitorShare[]
  /** Proven robots with a page view in range. In none of the other figures. */
  robotsLeftOut: number
}

export interface CorrelationRow {
  /** The pair of interests, e.g. 'Map' and 'Events & training' — resource
   *  pages, plus 'Chatbot' for chatbot use. */
  a: string
  b: string
  /** Visitors who engaged with BOTH (visited the page, or clicked one of its
   *  listings — clicks reach back before page-view tracking began). */
  both: number
  /** Visitors who engaged with each side at all, the overlap denominators. */
  aTotal: number
  bTotal: number
}

/** One page's distinct visitors who did a thing (filtered, clicked a listing,
 *  …) against the page's distinct visitors — the "% of visitors" columns.
 *  Always per-visitor, whichever count mode is active (a share of visitors
 *  only makes sense that way). */
export interface VisitorShare {
  name: string
  /** Distinct visitors who did it on this page at least once in range. */
  active: number
  /** The page's distinct page-view visitors — the % denominator. 0 when the
   *  range predates page-view tracking (15 July 2026). */
  visitors: number
}

/** The site-wide tiles' figures over time (each tab's "over time" panel):
 *  per-day (or per-hour) values for the range, its totals, and the totals
 *  for the stretch just before it. Each total is the figure the panels below
 *  show; people are always counted once, clicks and signups follow the count
 *  mode as their tables do. */
export interface DashboardTrends {
  frame: TrendFrame
  /** Distinct visitors (page views). */
  visitors: TrendMetric
  /** Visits, each counted on the day it began. */
  visits: TrendMetric
  pageViews: TrendMetric
  /** Listing clicks on every page, as Clicks by page counts them. */
  listingClicks: TrendMetric
  /** The chatbot funnel, in people. */
  chatbotOpened: TrendMetric
  chatbotMessaged: TrendMetric
  chatbotClicked: TrendMetric
  /** The site search funnel, in people. */
  searchOpened: TrendMetric
  searchTyped: TrendMetric
  searchClicked: TrendMetric
  /** Submits of the newsletter signup boxes. */
  newsletterSubmits: TrendMetric
  /** Signups through the site that ActiveCampaign took. */
  newsletterSignups: TrendMetric
  /** Readers who confirmed (landed on /subscribed/<key>). */
  newsletterConfirmed: TrendMetric
  /** Visits from links in the newsletters. */
  newsletterVisits: TrendMetric
}

/** The selected resource page's tiles over time. */
export interface PageTrends {
  /** Distinct visitors to the page. */
  visitors: TrendMetric
  pageViews: TrendMetric
  /** Its listing clicks, every source, as its tab's total counts them. */
  listingClicks: TrendMetric
  /** Filter values turned on, as Filter usage counts them. */
  filterUses: TrendMetric
}

export interface DashboardData {
  /** Which backend served this data — surfaced in the UI so it's obvious in dev. */
  source: 'redis' | 'local-file' | 'none'
  /** True if the store couldn't be read (e.g. Redis outage); UI shows a notice. */
  error?: boolean
  /** Total events within the selected range. */
  totalEvents: number
  byPage: Counted[]
  /** Which resource page the per-listing panels below reflect. Null only when
   *  no page has any clicks in range. */
  selectedPage: string | null
  /** Top listings for `selectedPage`, with each one's slot range this period. */
  topListings: ListingRow[]
  /** `selectedPage`'s clicks bucketed by the slot they happened in, ordered F1,
   *  F2, 1, 2, 3… — answers "do higher slots draw more clicks" for that page. */
  byPosition: Counted[]
  /** Site-wide most-clicked listings, across every page (not scoped to
   *  `selectedPage`). Each row carries the page it came from. */
  topListingsOverall: OverallListingRow[]
  /** Every click across every page bucketed by the slot it happened in, ordered
   *  F1, F2, 1, 2, 3… — the site-wide version of `byPosition`. */
  byPositionOverall: Counted[]
  /** For pages in PAGE_SPLITS: the selected page's clicks split across the
   *  page's surfaces or views (Map vs Cards on map pages, Online vs In person
   *  on Events, Upcoming vs Recurring on Training). Empty for other pages.
   *  Always the full split, even when one source is selected, so the user can
   *  switch between them. */
  bySource: Counted[]
  /** The source the per-listing panels are filtered to (a slug of one of the
   *  page's split labels, or 'untracked'), or null for all sources. Only ever
   *  set on pages in PAGE_SPLITS. */
  selectedSource: string | null
  /** Filter activations per resource page — the Overview's "how much do
   *  filters get used where" table. */
  filtersByPage: Counted[]
  /** The selected page's filter activations per filter group ('Type',
   *  'Focus', …). */
  filterGroups: Counted[]
  /** The selected page's filter activations per 'Group: Value' pair, ranked —
   *  the "which options do people actually pick" table. */
  filterValues: Counted[]
  /** Distinct visitors who turned on at least one filter on the selected page
   *  in range. */
  filterUsers: number
  /** The selected page's filter removals per 'Group: Value' pair, ranked: how
   *  often visitors switch a value off again (recorded since 20 Nov 2026). */
  filterRemovals: Counted[]
  /** Per page with filter activity: distinct visitors who turned on at least
   *  one filter vs the page's distinct visitors. */
  filterShareByPage: VisitorShare[]
  /** Distinct visitors who clicked a listing on each page vs the page's
   *  distinct visitors — Clicks by page's "% of visitors" column. */
  clickShareByPage: VisitorShare[]
  /** Contribute-button clicks (Add / Suggest a correction / extra rows) per
   *  resource page — the Overview's rollup. */
  contributeByPage: Counted[]
  /** The selected page's contribute clicks per button label. */
  contributeButtons: Counted[]
  /** Distinct visitors who clicked a contribute button on each page vs the
   *  page's distinct visitors. */
  contributeShareByPage: VisitorShare[]
  /** "View data in Airtable" card clicks per resource page. */
  airtableByPage: Counted[]
  /** The selected page's "View data in Airtable" card clicks. */
  airtableViews: number
  /** Distinct visitors who clicked a "View data in Airtable" card on each
   *  page vs the page's distinct visitors. */
  airtableShareByPage: VisitorShare[]
  /** Map pages only: visitors reaching the listings below the map (cards_view
   *  — once per page load, when the cards section scrolls into the upper half
   *  of the screen) and clicks on the button on the map that scrolls there.
   *  The counts follow the unique/total mode; the shares divide distinct
   *  visitors who did it by the page's distinct visitors. 0/null elsewhere. */
  cardsViews: number
  cardsViewShare: VisitorShare | null
  cardsButtonClicks: number
  cardsButtonShare: VisitorShare | null
  /** Pages with tabs that record switches (Communities): switches per tab
   *  switched to (view_switch; the count follows the unique/total mode), and
   *  distinct visitors who switched to each vs the page's distinct visitors.
   *  Empty elsewhere. */
  viewSwitches: Counted[]
  viewSwitchShare: VisitorShare[]
  /** Newsletter signup-box submits per page (the box lives on Events,
   *  Training, and Funding). Submits, not completed signups. */
  newsletterByPage: Counted[]
  /** Distinct visitors who submitted the newsletter box on each page vs the
   *  page's distinct visitors. */
  newsletterShareByPage: VisitorShare[]
  /** The Overview by-page tables' Total rows: distinct visitors who clicked
   *  any listing / contribute button / Airtable card anywhere on the site vs
   *  distinct visitors site-wide — a visitor active on three pages counts
   *  once on both sides. */
  siteClickShare: VisitorShare | null
  siteContributeShare: VisitorShare | null
  siteAirtableShare: VisitorShare | null
  /** Same for the newsletter box, but divided by visitors to the pages that
   *  have it (Events, Training, and Funding) rather than the whole site. */
  siteNewsletterShare: VisitorShare | null
  /** How the boxes' signups through the site ended (through ActiveCampaign:
   *  Events and Training from 8 October 2026, Funding from its move day),
   *  per page, and what went wrong when they didn't. */
  newsletterResults: NewsletterSignupResults
  /** Each newsletter's past issues page (/newsletter/<key>, from 10 October
   *  2026): its views and where its clicks went. */
  newsletterArchive: NewsletterArchiveRow[]
  /** The newsletters page (/newsletter): its visits, its settings opened
   *  from the emails' "Manage subscriptions" link, and what changed. */
  newslettersPage: NewslettersPageStats
  /** Each newsletter's signups through the site beside the readers who
   *  confirmed (landed on /subscribed/<key>). */
  newsletterConfirmed: NewsletterConfirmRow[]
  /** Views of each issue's web and text versions on aisafety.com. */
  newsletterCopies: NewsletterCopyRow[]
  /** The Funding box's card link to Substack and the footer's Newsletters
   *  links. */
  newsletterLinks: NewsletterLinkRow[]
  /** Visits from links in the newsletters, and what came of them. */
  newsletterVisits: NewsletterVisits
  /** For `selectedPage`'s own tables: distinct visitors per listing / slot /
   *  filter group / filter value / contribute button / hovered listing,
   *  each against the page's distinct visitors. Keyed by the same row names
   *  the corresponding tables use. */
  listingShare: VisitorShare[]
  /** The Top listings footer's "% of visitors": distinct visitors who clicked
   *  ANY listing on `selectedPage` vs the page's distinct visitors. Not the
   *  sum of the `listingShare` rows — a visitor who clicked three listings
   *  counts once here. Narrowed by `selectedSource` like the rows above it.
   *  Null when no page is selected. */
  anyListingShare: VisitorShare | null
  positionShare: VisitorShare[]
  filterGroupShare: VisitorShare[]
  filterValueShare: VisitorShare[]
  /** The Filter usage/values footers' "% of visitors": distinct visitors who
   *  turned on ANY filter on `selectedPage` vs the page's distinct visitors.
   *  Not the sum of the `filterGroupShare` rows — a visitor who used three
   *  filters counts once here. Null when no page is selected. */
  anyFilterShare: VisitorShare | null
  /** Distinct visitors who switched ANY filter value off on `selectedPage` vs
   *  the page's distinct visitors. Null when no page is selected. */
  anyFilterRemoveShare: VisitorShare | null
  /** Contribute buttons' footer: distinct visitors who clicked ANY contribute
   *  button on `selectedPage` vs the page's distinct visitors. */
  anyContributeShare: VisitorShare | null
  /** Top hovered listings' footer (map pages only): distinct visitors who
   *  hovered ANY listing on `selectedPage` vs the page's distinct visitors. */
  anyHoverShare: VisitorShare | null
  contributeButtonShare: VisitorShare[]
  hoverShare: VisitorShare[]
  /** Clicks on the footer's external links, one row per link ('Donate',
   *  'AI Safety Funding', …), sitewide. */
  footerClicks: Counted[]
  /** Opens of the global nav's +N menu, one row per method ('Hover' |
   *  'Tap'), sitewide. */
  navOverflowOpens: Counted[]
  /** Per method: distinct visitors who opened the +N menu that way vs
   *  distinct visitors site-wide — the nav is on every page, so the site is
   *  the denominator. Keyed by the row names `navOverflowOpens` uses. */
  navOverflowOpenShare: VisitorShare[]
  /** The +N table's Total row: distinct visitors who opened the menu at all
   *  vs distinct visitors site-wide. */
  anyNavOverflowOpenShare: VisitorShare
  /** The callcongress.ai banner (visitors in the USA, December 2026 to
   *  15 January 2027): 'Saw it', 'Clicked through', 'Closed it', in that
   *  order, following the count mode. Views are counted once per browser
   *  session. */
  callBanner: Counted[]
  /** The listing suggestion form (/suggest, from December 2026): each step in
   *  the order it happens, following the count mode. */
  suggestForm: Counted[]
  /** The suggestions sent, per page they were for. */
  suggestFormPages: Counted[]
  /** The press and media page (/media, from 19 September 2026): its copy,
   *  download, email and jump-button clicks, per action and per item. */
  press: PressPanelData
  /** For pages with a map (Map, Communities): `selectedPage`'s most-hovered
   *  map listings — tooltip dwells (500 ms cursor rest on desktop, first tap
   *  on mobile), grouped like `topListings` and following the same unique/
   *  total count mode. Never narrowed by `selectedSource` (every hover is by
   *  definition from the map). Empty for pages without a map. */
  topHovered: ListingRow[]
  /** The Map tab's by-area rollup input: the page's clicks per listing with
   *  the `selectedSource` filter ignored, so the rollup's click column shares
   *  a basis with `topHovered` (which is never source-narrowed). Same rows as
   *  `topListings` when no source is selected. Empty for every page but Map —
   *  only the Map page has areas. */
  areaClicks: ListingRow[]
  funnel: ChatbotFunnel
  /** The Chatbot tab's event-derived panels (opens and reply clicks). */
  chatbot: ChatbotPanelData
  /** The Search tab's event-derived panels (opens, queries, result clicks). */
  search: SearchPanelData
  /** The Map tab's search-box panels (opens, queries, picks). Empty on every
   *  other page — only the Field map has the box. */
  mapSearch: MapSearchPanelData
  /** The Funding tab's "Describe your project" panel. Empty on every other
   *  page. */
  projectFilter: ProjectFilterPanelData
  /** The privacy page's analytics switch, one bucket per browser by its latest
   *  toggle in range: `off` = switched analytics off and hasn't switched it
   *  back, `on` = switched it back on. Changing your mind moves a browser
   *  between buckets rather than counting it in both. */
  optOuts: { off: number; on: number }
  /** First-party page views (recorded from 15 July 2026). */
  visits: VisitsData
  /** The site-wide tiles over time. */
  trends: DashboardTrends
  /** The selected page's tiles over time. */
  pageTrends: PageTrends
  /** The Org lookup tab's figures, when it asked for them (a search). */
  org?: OrgLookupData
  /** Cross-interest overlaps between pages (and the chatbot), from anonymous
   *  visitor ids: pairs ranked by how many visitors engaged with both. */
  correlations: CorrelationRow[]
  /** Recent clicks and chatbot/search events — page views, map hovers and
   *  cards-section views are excluded so the feed stays an activity log
   *  rather than a firehose. */
  recent: AnalyticsEvent[]
  /** Timestamp of the oldest event in the WHOLE store (not just the selected
   *  range) — lets the dashboard say how far back its data actually goes.
   *  Undefined when the store is empty or the oldest event can't be read. */
  oldestTs?: string
  /** False until backfillFirstSeen() has run against the Redis store: before
   *  that, visitors from before the feature deployed look new on their next
   *  visit. Always true for the dev file store, which derives first-seen
   *  from the whole file. */
  firstSeenBackfilled: boolean
  /** Set when the newest stored month already holds more than
   *  HIGH_TRAFFIC_RATIO times the whole previous month — the dashboard warns
   *  so a flood gets checked. Independent of the selected range. Normally
   *  null. */
  highTraffic: {
    month: string
    count: number
    prevMonth: string
    prevCount: number
  } | null
}

const NO_TREND: TrendMetric = {
  total: 0,
  previous: null,
  points: [],
  weekly: null,
}

const EMPTY: Omit<DashboardData, 'source'> = {
  totalEvents: 0,
  byPage: [],
  selectedPage: null,
  topListings: [],
  byPosition: [],
  topListingsOverall: [],
  byPositionOverall: [],
  bySource: [],
  selectedSource: null,
  filtersByPage: [],
  filterGroups: [],
  filterValues: [],
  filterUsers: 0,
  filterRemovals: [],
  anyFilterRemoveShare: null,
  filterShareByPage: [],
  clickShareByPage: [],
  contributeByPage: [],
  contributeButtons: [],
  contributeShareByPage: [],
  airtableByPage: [],
  airtableViews: 0,
  airtableShareByPage: [],
  cardsViews: 0,
  cardsViewShare: null,
  cardsButtonClicks: 0,
  cardsButtonShare: null,
  viewSwitches: [],
  viewSwitchShare: [],
  newsletterByPage: [],
  newsletterShareByPage: [],
  siteClickShare: null,
  siteContributeShare: null,
  siteAirtableShare: null,
  siteNewsletterShare: null,
  newsletterResults: { byPage: [], errors: [] },
  newsletterArchive: [],
  newslettersPage: {
    views: 0,
    opened: 0,
    brokenLinks: 0,
    openFailures: 0,
    saves: 0,
    saveFailures: 0,
    rows: [],
  },
  newsletterConfirmed: [],
  newsletterCopies: [],
  newsletterLinks: [],
  newsletterVisits: { byNewsletter: [], pages: [], listings: [], issues: [] },
  listingShare: [],
  anyListingShare: null,
  positionShare: [],
  filterGroupShare: [],
  filterValueShare: [],
  anyFilterShare: null,
  anyContributeShare: null,
  anyHoverShare: null,
  contributeButtonShare: [],
  hoverShare: [],
  footerClicks: [],
  navOverflowOpens: [],
  navOverflowOpenShare: [],
  anyNavOverflowOpenShare: { name: 'Any open', active: 0, visitors: 0 },
  callBanner: [],
  suggestForm: [],
  suggestFormPages: [],
  press: {
    byAction: [],
    byItem: [],
    actionShare: [],
    anyShare: { name: 'Any action', active: 0, visitors: 0 },
  },
  topHovered: [],
  areaClicks: [],
  funnel: {
    opened: 0,
    typed: 0,
    clicked: 0,
    attached: 0,
    dictationStarted: 0,
    dictatedSent: 0,
  },
  chatbot: {
    opensByPage: [],
    openShareByPage: [],
    siteOpenShare: { name: 'Any page', active: 0, visitors: 0 },
    destinations: [],
    repeatUse: { tried: 0, cameBack: 0, usedAgain: 0 },
  },
  search: {
    funnel: { opened: 0, searched: 0, clicked: 0 },
    openMethods: [],
    opensByPage: [],
    openShareByPage: [],
    siteOpenShare: { name: 'Any page', active: 0, visitors: 0 },
    topQueries: [],
    noResultQueries: [],
    destinations: [],
  },
  mapSearch: {
    funnel: { opened: 0, searched: 0, picked: 0 },
    openShare: null,
    openMethods: [],
    topQueries: [],
    noResultQueries: [],
    picked: [],
  },
  projectFilter: {
    funnel: { opened: 0, searched: 0, clicked: 0 },
    openShare: null,
    outcomes: [],
    documents: [],
  },
  optOuts: { off: 0, on: 0 },
  visits: {
    byPage: [],
    totalViews: 0,
    uniqueVisitors: 0,
    visitCount: 0,
    newVisitors: 0,
    returningVisitors: 0,
    returningShareByPage: [],
    robotsLeftOut: 0,
  },
  trends: {
    frame: { unit: 'day', starts: [], startMs: 0, endMs: 0, previous: null },
    visitors: NO_TREND,
    visits: NO_TREND,
    pageViews: NO_TREND,
    listingClicks: NO_TREND,
    chatbotOpened: NO_TREND,
    chatbotMessaged: NO_TREND,
    chatbotClicked: NO_TREND,
    searchOpened: NO_TREND,
    searchTyped: NO_TREND,
    searchClicked: NO_TREND,
    newsletterSubmits: NO_TREND,
    newsletterSignups: NO_TREND,
    newsletterConfirmed: NO_TREND,
    newsletterVisits: NO_TREND,
  },
  pageTrends: {
    visitors: NO_TREND,
    pageViews: NO_TREND,
    listingClicks: NO_TREND,
    filterUses: NO_TREND,
  },
  firstSeenBackfilled: true,
  correlations: [],
  recent: [],
  highTraffic: null,
}

/** The pages listing clicks are tracked under on the live site. Clicks under
 *  any other name are the team testing, not visitors: the admin Queue's
 *  preview ('admin-queue'), or the unreleased /hire page ('Hire') on preview
 *  deployments, which wrote to the same store until 13 October 2026. The
 *  dashboard leaves those out, so they get no tab and no share of the click
 *  counts. */
const LISTING_PAGES = new Set([
  'Home',
  'Training',
  'Events',
  'Map',
  'Communities',
  'Self-study',
  'Jobs',
  'Funding',
  'Media channels',
  'Advisors',
  'Founders',
  'Projects',
])

/** Source filters offered on map pages. 'untracked' = neither map nor cards. */
/** Resource pages that have a map above their card list, so a click can come
 *  from either surface. Gates the hover panels (only maps emit hovers). */
const MAP_PAGES = new Set(['Map', 'Communities'])

/** Pages whose clicks are split across two surfaces or views, and the display
 *  labels of the split. A click's `source` carries the slug of the label it
 *  happened under (map pages tag the surface, Events/Training tag the active
 *  view toggle); untagged clicks — logged before the split was tracked — fall
 *  into an 'Untracked' bucket rather than being miscounted. */
const PAGE_SPLITS: Record<string, string[]> = {
  Map: ['Map', 'Cards'],
  Communities: ['Map', 'Cards'],
  Events: ['Online', 'In person'],
  Training: ['Upcoming', 'Recurring'],
}

/** 'In person' → 'in-person': how a split label appears in a click's `source`
 *  and in the dashboard's ?source query param. */
export function sourceSlug(label: string): string {
  return label.toLowerCase().replace(/ /g, '-')
}

/** What a listing click is counted under. Prefer the human label; fall back to
 *  id/url so nothing is silently dropped. */
function listingMember(e: AnalyticsEvent): string {
  return e.label || e.listingId || e.url || '(unknown)'
}

function tally(items: string[]): Counted[] {
  const m = new Map<string, number>()
  for (const k of items) m.set(k, (m.get(k) ?? 0) + 1)
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

/** Sort key putting the featured slots above the numbered list: F1, F2, 1, 2…
 *  Unparseable labels sort last so a stray value never crashes the ordering. */
function positionSortKey(p: string): number {
  if (p === 'F1') return -2
  if (p === 'F2') return -1
  const n = Number(p)
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER
}

/** Compact "lowest–highest slot" label for a listing's recorded positions, e.g.
 *  ['3','5','4'] → '3–5', ['F1','F1'] → 'F1'. Undefined for an empty set. */
function positionRange(positions: string[]): string | undefined {
  if (positions.length === 0) return undefined
  const sorted = [...positions].sort(
    (a, b) => positionSortKey(a) - positionSortKey(b)
  )
  const lo = sorted[0]
  const hi = sorted[sorted.length - 1]
  return lo === hi ? lo : `${lo}–${hi}`
}

/** Like tally(), but ordered by slot (F1, F2, 1, 2…) rather than by count, so
 *  the by-position table reads as a ladder from top slot to bottom. */
function tallyPositions(positions: string[]): Counted[] {
  const m = new Map<string, number>()
  for (const p of positions) m.set(p, (m.get(p) ?? 0) + 1)
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => positionSortKey(a.name) - positionSortKey(b.name))
}

// ─── The dashboard's time zone ───────────────────────────────────────────────
// Day boundaries, "today" and displayed times all use one fixed reporting
// zone, the same for every viewer — the usual analytics convention (store
// UTC, report in one configured zone). UTC was chosen on 6 September 2026 so
// the definition of "a day" never depends on where the owner happens to be
// living. Change it here and nowhere else; the page says which zone it is.
export const DASHBOARD_TZ = 'UTC'

// Built once: toLocaleDateString constructs a fresh formatter on every call,
// and the unique-mode dedupes call dashboardDay for every click in range —
// that alone was about half of a dashboard render.
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: DASHBOARD_TZ })
// Day per quarter hour. Every time zone's offset, and every change of offset,
// falls on a quarter hour, so all instants in one 15-minute bucket share a
// calendar day. Grows by 96 short entries a day of data.
const QUARTER_HOUR = 15 * 60_000
const dayByQuarterHour = new Map<number, string>()

/** "2026-09-05" — the dashboard-zone calendar day an instant falls on. */
export function dashboardDay(ms: number): string {
  const bucket = Math.floor(ms / QUARTER_HOUR)
  let day = dayByQuarterHour.get(bucket)
  if (day === undefined) {
    day = DAY_FORMAT.format(ms)
    dayByQuarterHour.set(bucket, day)
  }
  return day
}

/** "+00:00" / "+01:00" — the dashboard zone's UTC offset on a given day, for
 *  turning a calendar date into an epoch bound (DST-aware should the zone
 *  ever be one that has it). */
export function dashboardOffset(day: string): string {
  const probe = new Date(`${day}T12:00:00Z`)
  const part = new Intl.DateTimeFormat('en-GB', {
    timeZone: DASHBOARD_TZ,
    timeZoneName: 'longOffset',
  })
    .formatToParts(probe)
    .find(p => p.type === 'timeZoneName')?.value
  const m = /GMT([+-]\d{2}:\d{2})/.exec(part ?? '')
  return m ? m[1] : '+00:00'
}

/** Collapse repeat events so a visitor counts once per listing per day: keep
 *  only the most recent event per (visitor, day, page, listing). Used for
 *  listing clicks, and by topHovered for map hovers — same key, same
 *  semantics, and the two types are always deduped separately. The day is the
 *  dashboard's (DASHBOARD_TZ, see dashboardDay), matching the date-range bounds.
 *  Clicks with no id
 *  (e.g. private browsing, where we can't tell visitors apart) are each kept.
 *  Expects a newest-first list, so the first time a key is seen is the most
 *  recent click. */
function uniqueClicks(clicks: AnalyticsEvent[]): AnalyticsEvent[] {
  const seen = new Set<string>()
  const out: AnalyticsEvent[] = []
  for (const e of clicks) {
    if (!e.vid) {
      out.push(e)
      continue
    }
    const t = Date.parse(e.ts)
    const day = Number.isNaN(t) ? '' : dashboardDay(t)
    const key = `${e.vid}\x00${day}\x00${e.page ?? ''}\x00${listingMember(e)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(e)
  }
  return out
}

/** Unique-mode dedupe for filter activations: one per visitor per group+value
 *  per dashboard-zone day. The group (`source`) is part of the key — the same value
 *  under two groups (e.g. 'Online') stays two activations. */
function uniqueFilterApplies(events: AnalyticsEvent[]): AnalyticsEvent[] {
  const seen = new Set<string>()
  const out: AnalyticsEvent[] = []
  for (const e of events) {
    if (!e.vid) {
      out.push(e)
      continue
    }
    const t = Date.parse(e.ts)
    const day = Number.isNaN(t) ? '' : dashboardDay(t)
    const key = `${e.vid}\x00${day}\x00${e.page ?? ''}\x00${e.source ?? ''}\x00${e.label ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(e)
  }
  return out
}

/** Group events into one row per listing, ranked by count: the range of slots
 *  it was hit at (from positions stamped at event time — hover events carry
 *  none, so their rows get no slot) plus a representative url/id/area. Expects
 *  a newest-first list, so the first url/id/area seen for a listing is the
 *  most recent — older events only fill fields still missing. */
function listingRows(events: AnalyticsEvent[]): ListingRow[] {
  const perListing = new Map<
    string,
    {
      count: number
      positions: string[]
      url?: string
      listingId?: string
      area?: string
    }
  >()
  for (const e of events) {
    const k = listingMember(e)
    const g = perListing.get(k) ?? {
      count: 0,
      positions: [],
      url: e.url,
      listingId: e.listingId,
      area: e.area,
    }
    g.count += 1
    if (e.position) g.positions.push(e.position)
    if (!g.url && e.url) g.url = e.url
    if (!g.listingId && e.listingId) g.listingId = e.listingId
    if (!g.area && e.area) g.area = e.area
    perListing.set(k, g)
  }
  return [...perListing.entries()]
    .map(([name, g]) => ({
      name,
      count: g.count,
      position: positionRange(g.positions),
      url: g.url,
      listingId: g.listingId,
      area: g.area,
    }))
    .sort((a, b) => b.count - a.count)
}

/** The dashboard fields that depend on which resource page is selected (and
 *  its ?source filter). Everything else is site-wide: the same on every tab. */
type PageFields = Pick<
  DashboardData,
  | 'selectedPage'
  | 'topListings'
  | 'byPosition'
  | 'bySource'
  | 'selectedSource'
  | 'filterGroups'
  | 'filterValues'
  | 'filterUsers'
  | 'filterRemovals'
  | 'anyFilterRemoveShare'
  | 'listingShare'
  | 'anyListingShare'
  | 'positionShare'
  | 'filterGroupShare'
  | 'filterValueShare'
  | 'anyFilterShare'
  | 'contributeButtons'
  | 'contributeButtonShare'
  | 'anyContributeShare'
  | 'airtableViews'
  | 'cardsViews'
  | 'cardsViewShare'
  | 'cardsButtonClicks'
  | 'cardsButtonShare'
  | 'viewSwitches'
  | 'viewSwitchShare'
  | 'topHovered'
  | 'hoverShare'
  | 'anyHoverShare'
  | 'areaClicks'
  | 'mapSearch'
  | 'projectFilter'
  | 'pageTrends'
  | 'org'
>
type AggregateFields = Omit<
  DashboardData,
  'source' | 'error' | 'oldestTs' | 'highTraffic' | 'firstSeenBackfilled'
>
type SiteFields = Omit<AggregateFields, keyof PageFields>

/** The site-wide half of the dashboard for one date range and count mode,
 *  plus the in-range event sets the per-page half is cut from. Built once and
 *  shared by every tab, so switching tabs only redoes the (small) page part.
 *  Never mutated after it's built, apart from the lazily filled hover sets. */
interface SiteView {
  fields: SiteFields
  inRange: AnalyticsEvent[]
  range: DateRange
  unique: boolean
  /** Listing clicks, deduped in unique mode. */
  clicks: AnalyticsEvent[]
  filterHits: AnalyticsEvent[]
  filterApplies: AnalyticsEvent[]
  contributeHits: AnalyticsEvent[]
  contributeClicks: AnalyticsEvent[]
  airtableClicks: AnalyticsEvent[]
  viewVidsByPage: Map<string, Set<string>>
  /** Every map hover in range, deduped in unique mode. Only the map pages
   *  read it, so it's worked out on first use. */
  hovers?: AnalyticsEvent[]
  /** What the selected page's tiles count, by page (siteTrends). */
  pageTiles: PageTileEvents
}

/** Aggregate a newest-first event list into the dashboard view, filtered to the
 *  given date range. `selectedPageReq` chooses which resource page the
 *  per-listing panels reflect; it falls back to Funding, then the busiest page.
 *  `unique` (default) counts each visitor once per listing per day; pass false
 *  to count every click. */
function aggregate(
  all: AnalyticsEvent[],
  range: DateRange,
  selectedPageReq?: string,
  unique = true,
  sourceReq?: string,
  firstSeen: Map<string, number> = new Map(),
  /** The Org lookup tab's search, already matched against the catalog. */
  org: OrgSpec | null = null
): AggregateFields {
  // `all` is every event there is (the dev store), so the stretch before the
  // range is always there to compare with.
  const now = Date.now()
  const site = aggregateSite(
    all,
    range,
    unique,
    firstSeen,
    previousWindow(range, now),
    now
  )
  return {
    ...site.fields,
    ...aggregatePage(site, selectedPageReq, sourceReq, org),
  }
}

/** Distinct visitor ids among the events; those without one can't count. */
function distinctVids(hits: AnalyticsEvent[]): number {
  const vids = new Set<string>()
  for (const e of hits) if (e.vid) vids.add(e.vid)
  return vids.size
}

/** The site-wide half of aggregate(): every panel that's the same whichever
 *  tab is open. */
function aggregateSite(
  stored: AnalyticsEvent[],
  { startMs, endMs }: DateRange,
  unique: boolean,
  /** Epoch ms each visitor was first seen (any event, whole store), for at
   *  least every visitor with a page view in range. What makes "returning"
   *  knowable without reading the months before the range. */
  firstSeen: Map<string, number>,
  /** The stretch the tiles compare with, when `stored` holds its events (the
   *  store reads them only when they're there and fit: loadSiteView). */
  previous: TrendWindow | null,
  now: number
): SiteView {
  // Store timestamps compare as text, much faster than parsing each of a
  // few hundred thousand (within).
  const inside = within({ startMs, endMs })
  const { people: all, robots } = splitRobots(stored)
  const inRange = all.filter(e => inside(e.ts))
  // Every click table below derives from this set. In unique mode it's deduped
  // to one click per visitor per listing per day, so repeat clicks don't inflate
  // the counts; in total mode every click is counted. Filtered by type, not by
  // "has a page": chatbot events also carry the page they happened on, and must
  // not count as listing clicks. Only the live site's pages (LISTING_PAGES):
  // the team's test clicks get no tab and no share of the counts.
  const pageHits = inRange.filter(
    e =>
      e.type === 'listing_click' && e.page != null && LISTING_PAGES.has(e.page)
  )
  const clicks = unique ? uniqueClicks(pageHits) : pageHits
  const usersOf = (type: string) =>
    uniqueUsers(inRange.filter(e => e.type === type))

  const byPage = tally(clicks.map(e => e.page as string))

  // Site-wide leaderboards, independent of the selected page: the most-clicked
  // listings and the busiest slots across every page. Keyed by page+listing so
  // the same name on two pages stays two rows (each keeps its own page pill).
  const perOverall = new Map<
    string,
    { name: string; page?: string; count: number; url?: string }
  >()
  for (const e of clicks) {
    const name = listingMember(e)
    const key = `${e.page ?? ''}\x00${name}`
    // clicks is newest-first, so the first url seen for a listing is the latest.
    const g = perOverall.get(key) ?? {
      name,
      page: e.page,
      count: 0,
      url: e.url,
    }
    g.count += 1
    if (!g.url && e.url) g.url = e.url
    perOverall.set(key, g)
  }
  const topListingsOverall: OverallListingRow[] = [...perOverall.values()]
    .map(g => ({ name: g.name, page: g.page, count: g.count, url: g.url }))
    .sort((a, b) => b.count - a.count)
  const byPositionOverall = tallyPositions(
    clicks.map(e => e.position).filter((p): p is string => p != null)
  )

  // Filter usage. One filter_apply per value a visitor turns on; unique mode
  // counts each group+value once per visitor per day, total mode every toggle.
  const filterHits = inRange.filter(e => e.type === 'filter_apply' && e.page)
  const filterApplies = unique ? uniqueFilterApplies(filterHits) : filterHits
  const filtersByPage = tally(filterApplies.map(e => e.page as string))

  // The "% of visitors" columns: distinct doing-vids per page (filtering,
  // clicking a listing, …) against distinct page_view vids per page.
  // Deliberately ignores the unique/total mode — a share of visitors is only
  // meaningful per-visitor. Events without a visitor id (private browsing)
  // can't contribute.
  const viewVidsByPage = pageViewVids(inRange, p => PAGE_NAME_BY_PATH[p] ?? p)
  const shareByPage = (hits: AnalyticsEvent[]): VisitorShare[] => {
    const vidsByPage = new Map<string, Set<string>>()
    for (const e of hits) {
      if (!e.vid || !e.page) continue
      const set = vidsByPage.get(e.page) ?? new Set<string>()
      set.add(e.vid)
      vidsByPage.set(e.page, set)
    }
    return [...vidsByPage.entries()]
      .map(([name, vids]) => ({
        name,
        active: vids.size,
        visitors: viewVidsByPage.get(name)?.size ?? 0,
      }))
      .sort((a, b) => b.active - a.active)
  }
  const filterShareByPage = shareByPage(filterHits)
  const clickShareByPage = shareByPage(pageHits)

  // Contribute-button and Airtable-card clicks. uniqueClicks dedupes on
  // page+label, which is exactly the button identity here.
  const contributeHits = inRange.filter(
    e => e.type === 'contribute_click' && e.page
  )
  const contributeClicks = unique
    ? uniqueClicks(contributeHits)
    : contributeHits
  const contributeByPage = tally(contributeClicks.map(e => e.page as string))
  const contributeShareByPage = shareByPage(contributeHits)
  const airtableHits = inRange.filter(e => e.type === 'airtable_view' && e.page)
  const airtableClicks = unique ? uniqueClicks(airtableHits) : airtableHits
  const airtableByPage = tally(airtableClicks.map(e => e.page as string))
  const airtableShareByPage = shareByPage(airtableHits)
  const newsletterHits = inRange.filter(
    e => e.type === 'newsletter_signup' && e.page
  )
  const newsletterSubmits = unique
    ? uniqueClicks(newsletterHits)
    : newsletterHits
  const newsletterByPage = tally(newsletterSubmits.map(e => e.page as string))
  const newsletterShareByPage = shareByPage(newsletterHits)

  // The Overview by-page tables' Total rows: distinct visitors who did the
  // thing anywhere on the site vs distinct visitors site-wide — both sides
  // count a visitor once however many pages they touched.
  const siteVisitors = new Set<string>()
  for (const vids of viewVidsByPage.values())
    for (const v of vids) siteVisitors.add(v)
  const anyOnSite = (hits: AnalyticsEvent[], name: string): VisitorShare => ({
    name,
    active: distinctVids(hits),
    visitors: siteVisitors.size,
  })
  const siteClickShare = anyOnSite(pageHits, 'Any listing')
  const siteContributeShare = anyOnSite(contributeHits, 'Any button')
  const siteAirtableShare = anyOnSite(airtableHits, 'Any card')
  // The newsletter box only renders on Events, Training, Funding and the
  // past issues pages, so its Total row divides by those pages' visitors — a site-wide denominator
  // would count visitors who never saw the box.
  const newsletterVisitors = new Set<string>()
  for (const p of NEWSLETTER_BOX_PAGES)
    for (const v of viewVidsByPage.get(p) ?? []) newsletterVisitors.add(v)
  const siteNewsletterShare: VisitorShare = {
    name: 'Any submit',
    active: distinctVids(newsletterHits),
    visitors: newsletterVisitors.size,
  }
  const footerHits = inRange.filter(e => e.type === 'footer_click')
  const footerEvents = unique ? uniqueClicks(footerHits) : footerHits
  const footerClicks = tally(footerEvents.map(e => listingMember(e)))
  // The global nav's +N menu: opens by method, sitewide, following the count
  // mode (unique = one per visitor per method). Shares divide by all site
  // visitors, since the nav is on every page.
  const navOpens = inRange.filter(e => e.type === 'nav_overflow_open')
  const navOpenMethod = (e: AnalyticsEvent) =>
    NAV_OVERFLOW_OPEN_LABEL[e.source ?? ''] ?? 'Unknown'
  const navOverflowOpens = tallyBy(navOpens, navOpenMethod, unique)
  const navOverflowOpenShare = navOverflowOpens.map(row =>
    anyOnSite(
      navOpens.filter(e => navOpenMethod(e) === row.name),
      row.name
    )
  )
  const anyNavOverflowOpenShare = anyOnSite(navOpens, 'Any open')
  // The callcongress.ai banner: views, clicks and closes, in that order
  // (a funnel reads top to bottom, whatever the counts).
  const bannerTally = tallyBy(
    inRange.filter(e => e.type === 'call_banner'),
    e => CALL_BANNER_LABEL[e.source ?? ''] ?? 'Unknown',
    unique
  )
  const callBanner = [...bannerTally].sort(
    (a, b) =>
      (CALL_BANNER_ORDER.indexOf(a.name) + 1 || 99) -
      (CALL_BANNER_ORDER.indexOf(b.name) + 1 || 99)
  )
  const suggest = suggestFormPanel(inRange, unique)
  const press = pressPanel(inRange, unique, viewVidsByPage.get('/media'))

  const newsletterResults = newsletterSignupResults(inRange, unique)

  // The tiles over time, worked out once per view (siteTrends).
  const visits = {
    ...visitsData(inRange, unique, firstSeen, startMs, viewVidsByPage),
    robotsLeftOut: uniqueUsers(
      stored.filter(
        e =>
          e.type === 'page_view' &&
          e.vid != null &&
          robots.has(e.vid) &&
          inside(e.ts)
      )
    ),
  }
  const { trends, pageTiles } = siteTrends(
    all,
    inRange,
    { startMs, endMs },
    now,
    previous,
    unique,
    {
      clicks,
      filterApplies,
      newsletterSubmits,
      visitors: visits.uniqueVisitors,
    }
  )

  return {
    inRange,
    range: { startMs, endMs },
    unique,
    clicks,
    filterHits,
    filterApplies,
    contributeHits,
    contributeClicks,
    airtableClicks,
    viewVidsByPage,
    pageTiles,
    fields: {
      totalEvents: inRange.length,
      byPage,
      topListingsOverall,
      byPositionOverall,
      filtersByPage,
      filterShareByPage,
      clickShareByPage,
      contributeByPage,
      contributeShareByPage,
      airtableByPage,
      airtableShareByPage,
      newsletterByPage,
      newsletterShareByPage,
      siteClickShare,
      siteContributeShare,
      siteAirtableShare,
      siteNewsletterShare,
      newsletterResults,
      newsletterArchive: newsletterArchiveStats(inRange, unique),
      newsletterConfirmed: newsletterConfirmations(
        inRange,
        unique,
        newsletterResults
      ),
      newsletterCopies: newsletterCopyViews(inRange, unique),
      newslettersPage: newslettersPageStats(inRange, unique),
      newsletterLinks: newsletterLinkClicks(inRange, unique),
      newsletterVisits: newsletterVisits(inRange),
      footerClicks,
      navOverflowOpens,
      navOverflowOpenShare,
      anyNavOverflowOpenShare,
      callBanner,
      suggestForm: suggest.steps,
      suggestFormPages: suggest.sentFor,
      press,
      funnel: {
        opened: usersOf('chatbot_open'),
        typed: usersOf('chatbot_message'),
        clicked: usersOf('chatbot_click'),
        attached: uniqueUsers(
          inRange.filter(
            e => e.type === 'chatbot_attach' && e.source === 'attached'
          )
        ),
        dictationStarted: uniqueUsers(
          inRange.filter(
            e => e.type === 'chatbot_dictate' && e.source === 'start'
          )
        ),
        dictatedSent: uniqueUsers(
          inRange.filter(
            e =>
              e.type === 'chatbot_message' &&
              (e.label ?? '').split(', ').includes('dictated')
          )
        ),
      },
      chatbot: chatbotPanels(inRange, unique),
      search: searchPanels(inRange, unique),
      optOuts: optOutSplit(inRange),
      visits,
      trends,
      correlations: correlations(inRange),
      // Newest-first already; page views, map hovers and cards-section views
      // are left out so the feed stays a log of deliberate actions rather than
      // a firehose of visits, passing cursors and scrolls.
      recent: inRange
        .filter(
          e =>
            e.type !== 'page_view' &&
            e.type !== NEWSLETTER_COPY_VIEW &&
            e.type !== 'listing_hover' &&
            e.type !== 'cards_view' &&
            // The team's test clicks (see LISTING_PAGES) stay out here too.
            (e.type !== 'listing_click' || LISTING_PAGES.has(e.page ?? ''))
        )
        .slice(0, 50),
    },
  }
}

/** What the page tiles count, grouped by page once per site view so a tab
 *  only picks its own: the in-range page views with each one's bucket, and
 *  the stretch before's views, clicks and filter uses (counted like their
 *  in-range twins). */
interface PageTileEvents {
  views: Map<string, { events: AnalyticsEvent[]; buckets: number[] }>
  prevViews: Map<string, AnalyticsEvent[]>
  prevClicks: Map<string, AnalyticsEvent[]>
  prevFilters: Map<string, AnalyticsEvent[]>
}

/** The events of the kinds the tiles count, in one pass over a list. */
function tileKinds(list: AnalyticsEvent[]) {
  const k = {
    views: [] as AnalyticsEvent[],
    clicks: [] as AnalyticsEvent[],
    filters: [] as AnalyticsEvent[],
    submits: [] as AnalyticsEvent[],
    signups: [] as AnalyticsEvent[],
    chatbotOpen: [] as AnalyticsEvent[],
    chatbotMessage: [] as AnalyticsEvent[],
    chatbotClick: [] as AnalyticsEvent[],
    searchOpen: [] as AnalyticsEvent[],
    searchQuery: [] as AnalyticsEvent[],
    searchClick: [] as AnalyticsEvent[],
  }
  for (const e of list) {
    switch (e.type) {
      case 'page_view':
        k.views.push(e)
        break
      case 'listing_click':
        if (e.page != null && LISTING_PAGES.has(e.page)) k.clicks.push(e)
        break
      case 'filter_apply':
        if (e.page) k.filters.push(e)
        break
      case 'newsletter_signup':
        if (e.page) k.submits.push(e)
        break
      case 'newsletter_signup_success':
        if (e.page) k.signups.push(e)
        break
      case 'chatbot_open':
        k.chatbotOpen.push(e)
        break
      case 'chatbot_message':
        k.chatbotMessage.push(e)
        break
      case 'chatbot_click':
        k.chatbotClick.push(e)
        break
      case 'search_open':
        k.searchOpen.push(e)
        break
      case 'search_query':
        if (e.query) k.searchQuery.push(e)
        break
      case 'search_click':
        k.searchClick.push(e)
        break
    }
  }
  return k
}

/** The tiles over time for a site view: each tile's per-bucket values over
 *  the range, its total (the figure the panels below show), and the same
 *  total over the stretch before the range (`previous`, when `all` holds
 *  it). People are always counted once; clicks, filter uses and signups
 *  follow the count mode as their tables do. `counted` passes in what
 *  aggregateSite has already worked out for the range. Worked out in a few
 *  passes, as it runs over every event in the range and the stretch before
 *  (a few hundred thousand), on every rebuild of the view. */
function siteTrends(
  all: AnalyticsEvent[],
  inRange: AnalyticsEvent[],
  range: DateRange,
  now: number,
  previous: TrendWindow | null,
  unique: boolean,
  counted: {
    clicks: AnalyticsEvent[]
    filterApplies: AnalyticsEvent[]
    newsletterSubmits: AnalyticsEvent[]
    visitors: number
  }
): { trends: DashboardTrends; pageTiles: PageTileEvents } {
  // The drawn stretch never starts before the oldest event read (newest
  // first, so the last one).
  const oldestRead = all.length > 0 ? Date.parse(all[all.length - 1].ts) : NaN
  const frame = trendFrame(
    range,
    now,
    Number.isNaN(oldestRead) ? Infinity : oldestRead,
    previous
  )
  const cur = tileKinds(inRange)
  const before = tileKinds(eventsIn(all, previous))
  // Signups through the site, deduped as newsletterSignupResults does: one
  // per visitor per page per day in unique mode.
  const signups = (hits: AnalyticsEvent[]) => {
    if (!unique) return hits
    const seen = new Set<string>()
    return hits.filter(e => {
      if (!e.vid) return true
      const key = `${e.vid}\x00${dashboardDay(Date.parse(e.ts))}\x00${e.page}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const prevClicks = unique ? uniqueClicks(before.clicks) : before.clicks
  const prevFilters = unique
    ? uniqueFilterApplies(before.filters)
    : before.filters
  const prevSubmits = unique ? uniqueClicks(before.submits) : before.submits

  const people = (
    hits: AnalyticsEvent[],
    prevHits: AnalyticsEvent[]
  ): TrendMetric => {
    const buckets = bucketsOf(frame, hits)
    const points = peoplePer(frame, hits, buckets)
    return {
      total: uniqueUsers(hits),
      previous: previous ? peopleIn(prevHits) : null,
      points,
      weekly: weeklyOf(frame, points, { events: hits, buckets }),
    }
  }
  const counts = (
    total: number,
    prevTotal: number,
    points: number[]
  ): TrendMetric => ({
    total,
    previous: previous ? prevTotal : null,
    points,
    weekly: weeklyOf(frame, points),
  })
  const events = (hits: AnalyticsEvent[], prevHits: AnalyticsEvent[]) =>
    counts(
      hits.length,
      prevHits.length,
      countPer(frame, bucketsOf(frame, hits))
    )
  const viewBuckets = bucketsOf(frame, cur.views)
  const visitBegins = visitStarts(cur.views, SESSION_GAP_MS)
  const visitorPoints = peoplePer(frame, cur.views, viewBuckets)
  const trends: DashboardTrends = {
    frame,
    visitors: {
      total: counted.visitors,
      previous: previous ? peopleIn(before.views) : null,
      points: visitorPoints,
      weekly: weeklyOf(frame, visitorPoints, {
        events: cur.views,
        buckets: viewBuckets,
      }),
    },
    visits: counts(
      visitBegins.length,
      previous ? visitStarts(before.views, SESSION_GAP_MS).length : 0,
      instantsPer(frame, visitBegins)
    ),
    pageViews: counts(
      cur.views.length,
      before.views.length,
      countPer(frame, viewBuckets)
    ),
    listingClicks: events(counted.clicks, prevClicks),
    chatbotOpened: people(cur.chatbotOpen, before.chatbotOpen),
    chatbotMessaged: people(cur.chatbotMessage, before.chatbotMessage),
    chatbotClicked: people(cur.chatbotClick, before.chatbotClick),
    searchOpened: people(cur.searchOpen, before.searchOpen),
    searchTyped: people(cur.searchQuery, before.searchQuery),
    searchClicked: people(cur.searchClick, before.searchClick),
    newsletterSubmits: events(counted.newsletterSubmits, prevSubmits),
    newsletterSignups: events(signups(cur.signups), signups(before.signups)),
    newsletterConfirmed: events(
      confirmLandings(cur.views, unique),
      confirmLandings(before.views, unique)
    ),
    newsletterVisits: events(
      newsletterLandings(cur.views),
      newsletterLandings(before.views)
    ),
  }

  const group = (
    hits: AnalyticsEvent[],
    keyOf: (e: AnalyticsEvent) => string
  ) => {
    const out = new Map<string, AnalyticsEvent[]>()
    for (const e of hits) {
      const key = keyOf(e)
      const list = out.get(key)
      if (list) list.push(e)
      else out.set(key, [e])
    }
    return out
  }
  const pageOf = (e: AnalyticsEvent) =>
    e.page ? (PAGE_NAME_BY_PATH[e.page] ?? e.page) : ''
  const views = new Map<
    string,
    { events: AnalyticsEvent[]; buckets: number[] }
  >()
  cur.views.forEach((e, k) => {
    const name = pageOf(e)
    let g = views.get(name)
    if (!g) views.set(name, (g = { events: [], buckets: [] }))
    g.events.push(e)
    g.buckets.push(viewBuckets[k])
  })
  return {
    trends,
    pageTiles: {
      views,
      prevViews: group(before.views, pageOf),
      prevClicks: group(prevClicks, e => e.page ?? ''),
      prevFilters: group(prevFilters, e => e.page ?? ''),
    },
  }
}

/** The per-page half of aggregate(): the panels for the selected resource
 *  page, cut from a site view's in-range events. */
function aggregatePage(
  site: SiteView,
  selectedPageReq?: string,
  sourceReq?: string,
  /** The Org lookup tab's search, already matched against the catalog. */
  org: OrgSpec | null = null
): PageFields {
  const { inRange, unique, clicks, filterHits, filterApplies } = site
  const pageNames = site.fields.byPage.map(p => p.name)
  // The page the listing panels drill into. An explicit request always wins —
  // even with no clicks in range — so selecting a quiet page's tab shows that
  // page (empty), not a fallback. With no request, default to Funding (Bryce's
  // main interest), then the busiest page.
  const selectedPage = selectedPageReq
    ? selectedPageReq
    : pageNames.includes('Funding')
      ? 'Funding'
      : (pageNames[0] ?? null)

  // On a page with a split (map surface, or the Events/Training view toggle)
  // the panels can be filtered to one click source. The split itself (bySource,
  // below) is always computed from every click on the page so the user can
  // switch sources; only the per-listing panels narrow.
  const split = selectedPage != null ? PAGE_SPLITS[selectedPage] : undefined
  const splitSlugs = split?.map(sourceSlug) ?? []
  const selectedSource =
    split && sourceReq && [...splitSlugs, 'untracked'].includes(sourceReq)
      ? sourceReq
      : null
  const matchesSource = (e: AnalyticsEvent): boolean => {
    if (selectedSource == null) return true // no filter
    if (selectedSource === 'untracked')
      return e.source == null || !splitSlugs.includes(e.source)
    return e.source === selectedSource
  }

  // For the selected page: total clicks per listing, the range of slots each was
  // clicked at (from positions stamped at click time, so it's period-accurate
  // even as the page is reordered), and a representative url for its favicon.
  // Every listing for the page, ranked by clicks — the dashboard shows the first
  // 50 and lets the user reveal more, so we return the full list rather than a
  // fixed top-N here.
  const pageClicksAll = clicks.filter(e => e.page === selectedPage)
  const pageClicks = pageClicksAll.filter(matchesSource)
  const topListings: ListingRow[] = listingRows(pageClicks)

  // Source split, only for pages in PAGE_SPLITS. Clicks are explicitly tagged
  // at click time; anything untagged (logged before source tracking, or a
  // surface we don't tag) is its own 'Untracked' bucket rather than being
  // miscounted. Honours the unique/total mode (same pageClicks). Only
  // non-empty buckets are shown.
  let bySource: Counted[] = []
  if (split) {
    const counts = new Map<string, number>(split.map(label => [label, 0]))
    let untracked = 0
    for (const e of pageClicksAll) {
      const label = split.find(l => sourceSlug(l) === e.source)
      if (label) counts.set(label, (counts.get(label) ?? 0) + 1)
      else untracked += 1
    }
    bySource = [
      ...split.map(label => ({ name: label, count: counts.get(label) ?? 0 })),
      { name: 'Untracked', count: untracked },
    ].filter(r => r.count > 0)
  }

  const pageFilters = filterApplies.filter(e => e.page === selectedPage)
  // Renamed filter titles and options are logged under their original names;
  // show the current wording so old and new clicks land in one row.
  const filterGroupName = (e: AnalyticsEvent) =>
    displayFilterGroup(e.page ?? '', e.source ?? '(unknown)')
  const filterValueName = (e: AnalyticsEvent) => {
    const group = e.source ?? '(unknown)'
    const label = e.label ?? '(unknown)'
    const page = e.page ?? ''
    return `${displayFilterGroup(page, group)}: ${displayFilterValue(page, group, label)}`
  }
  const filterGroups = tally(pageFilters.map(filterGroupName))
  const filterValues = tally(pageFilters.map(filterValueName))
  const filterUsers = uniqueUsers(
    filterHits.filter(e => e.page === selectedPage)
  )
  // Filter removals: a visitor switching a value off again. Same unique-mode
  // dedupe as activations (one per visitor per group+value per day).
  const removalHits = inRange.filter(
    e => e.type === 'filter_remove' && e.page === selectedPage
  )
  const pageRemovals = unique ? uniqueFilterApplies(removalHits) : removalHits
  const filterRemovals = tally(pageRemovals.map(filterValueName))

  // The selected page's own tables all share one "% of visitors" denominator:
  // that page's distinct page-view visitors. Rows are keyed exactly like the
  // tables they join (listing label, slot, 'Group: Value', button label).
  const pageVisitorCount =
    selectedPage != null
      ? (site.viewVidsByPage.get(selectedPage)?.size ?? 0)
      : 0
  const shareOnPage = (
    hits: AnalyticsEvent[],
    keyOf: (e: AnalyticsEvent) => string
  ): VisitorShare[] => {
    const vidsByKey = new Map<string, Set<string>>()
    for (const e of hits) {
      if (!e.vid) continue
      const key = keyOf(e)
      const set = vidsByKey.get(key) ?? new Set<string>()
      set.add(e.vid)
      vidsByKey.set(key, set)
    }
    return [...vidsByKey.entries()].map(([name, vids]) => ({
      name,
      active: vids.size,
      visitors: pageVisitorCount,
    }))
  }
  const listingShare = shareOnPage(pageClicks, listingMember)
  // The Total rows' "any at all" shares: one Set across every qualifying
  // event, so a visitor who did several still counts once — deliberately NOT
  // the sum of the per-row shares.
  const anyOnPage = (
    hits: AnalyticsEvent[],
    name: string
  ): VisitorShare | null =>
    selectedPage != null
      ? { name, active: distinctVids(hits), visitors: pageVisitorCount }
      : null
  const anyListingShare = anyOnPage(pageClicks, 'Any listing')
  const positionShare = shareOnPage(
    pageClicks.filter(e => e.position),
    e => e.position as string
  )
  const filterGroupShare = shareOnPage(pageFilters, filterGroupName)
  const filterValueShare = shareOnPage(pageFilters, filterValueName)
  const anyFilterShare = anyOnPage(pageFilters, 'Any filter')
  const anyFilterRemoveShare = anyOnPage(removalHits, 'Any filter')

  const contributeButtons = tally(
    site.contributeClicks
      .filter(e => e.page === selectedPage)
      .map(e => listingMember(e))
  )
  const pageContributeHits = site.contributeHits.filter(
    e => e.page === selectedPage
  )
  const contributeButtonShare = shareOnPage(pageContributeHits, listingMember)
  const anyContributeShare = anyOnPage(pageContributeHits, 'Any button')
  const airtableViews = site.airtableClicks.filter(
    e => e.page === selectedPage
  ).length

  // Most-hovered map listings for the selected page — tooltip dwells
  // (listing_hover events), grouped exactly like topListings but with no
  // position (hovers aren't slotted) and no source narrowing (every hover is
  // by definition from the map, so the ?source filter would be a no-op at
  // best and confusing at worst). Follows the unique/total count mode via the
  // same per-visitor-per-day dedupe as clicks. Map pages only — no other page
  // emits hover events.
  let topHovered: ListingRow[] = []
  let hoverShare: VisitorShare[] = []
  let anyHoverShare: VisitorShare | null = null
  // The cards section below the map: visitors reaching it, and the button
  // that scrolls there. Both events carry a fixed label, so uniqueClicks'
  // page+label dedupe makes unique mode one per visitor per day.
  let cardsViews = 0
  let cardsViewShare: VisitorShare | null = null
  let cardsButtonClicks = 0
  let cardsButtonShare: VisitorShare | null = null
  if (selectedPage != null && MAP_PAGES.has(selectedPage)) {
    if (!site.hovers) {
      const hoverHits = inRange.filter(
        e => e.type === 'listing_hover' && e.page
      )
      site.hovers = unique ? uniqueClicks(hoverHits) : hoverHits
    }
    const hovers = site.hovers.filter(e => e.page === selectedPage)
    topHovered = listingRows(hovers)
    hoverShare = shareOnPage(hovers, listingMember)
    anyHoverShare = anyOnPage(hovers, 'Any listing')

    const cardsViewHits = inRange.filter(
      e => e.type === 'cards_view' && e.page === selectedPage
    )
    cardsViews = (unique ? uniqueClicks(cardsViewHits) : cardsViewHits).length
    cardsViewShare = anyOnPage(cardsViewHits, 'Cards section')
    const cardsButtonHits = inRange.filter(
      e => e.type === 'cards_button_click' && e.page === selectedPage
    )
    cardsButtonClicks = (
      unique ? uniqueClicks(cardsButtonHits) : cardsButtonHits
    ).length
    cardsButtonShare = anyOnPage(cardsButtonHits, 'Cards button')
  }

  // Tab switches on the selected page, per tab switched to. The label is the
  // tab, so uniqueClicks' page+label dedupe makes unique mode one per
  // visitor per tab per day.
  const viewSwitchHits =
    selectedPage != null
      ? inRange.filter(e => e.type === 'view_switch' && e.page === selectedPage)
      : []
  const viewSwitches = tally(
    (unique ? uniqueClicks(viewSwitchHits) : viewSwitchHits).map(
      e => e.label ?? '(unknown)'
    )
  )
  const viewSwitchShare = shareOnPage(
    viewSwitchHits,
    e => e.label ?? '(unknown)'
  )

  // The Map tab's by-area rollup compares clicks against hovers per area, and
  // topHovered is never source-narrowed — so its click side must ignore the
  // ?source filter too, or the two columns quietly stop sharing a basis the
  // moment a source is selected. Same rows as topListings when no source is
  // selected; empty on every other page (only the Map page has areas).
  const areaClicks: ListingRow[] =
    selectedPage === 'Map'
      ? selectedSource
        ? listingRows(pageClicksAll)
        : topListings
      : []

  // The Map tab's search-box panels. Map page only — no other page has the
  // box. Never source-narrowed: a pick is by definition from the search.
  const mapSearch: MapSearchPanelData =
    selectedPage === 'Map'
      ? mapSearchPanels(inRange, unique, anyOnPage)
      : EMPTY.mapSearch

  // Like the map's search panels: one page has the box, never source-narrowed.
  const projectFilter: ProjectFilterPanelData =
    selectedPage === 'Funding'
      ? projectFilterPanel(inRange, unique, anyOnPage)
      : EMPTY.projectFilter

  // The page's tiles over time, counted like the site's (siteTrends).
  const { frame } = site.fields.trends
  const tiles = site.pageTiles
  const compared = frame.previous != null
  const page = selectedPage ?? ''
  const views = tiles.views.get(page) ?? { events: [], buckets: [] }
  const prevViews = tiles.prevViews.get(page) ?? []
  const pageCounts = (
    total: number,
    prevTotal: number,
    points: number[]
  ): TrendMetric => ({
    total,
    previous: compared ? prevTotal : null,
    points,
    weekly: weeklyOf(frame, points),
  })
  const pageEvents = (
    hits: AnalyticsEvent[],
    prevHits: AnalyticsEvent[] | undefined
  ) =>
    pageCounts(
      hits.length,
      prevHits?.length ?? 0,
      countPer(frame, bucketsOf(frame, hits))
    )
  const visitorPoints = peoplePer(frame, views.events, views.buckets)
  const pageTrends: PageTrends = {
    visitors: {
      total: uniqueUsers(views.events),
      previous: compared ? peopleIn(prevViews) : null,
      points: visitorPoints,
      weekly: weeklyOf(frame, visitorPoints, views),
    },
    pageViews: pageCounts(
      views.events.length,
      prevViews.length,
      countPer(frame, views.buckets)
    ),
    listingClicks: pageEvents(pageClicksAll, tiles.prevClicks.get(page)),
    filterUses: pageEvents(pageFilters, tiles.prevFilters.get(page)),
  }

  return {
    selectedPage,
    topListings,
    byPosition: tallyPositions(
      pageClicks.map(e => e.position).filter((p): p is string => p != null)
    ),
    bySource,
    selectedSource,
    filterGroups,
    filterValues,
    filterUsers,
    filterRemovals,
    anyFilterRemoveShare,
    listingShare,
    anyListingShare,
    positionShare,
    filterGroupShare,
    filterValueShare,
    anyFilterShare,
    contributeButtons,
    contributeButtonShare,
    anyContributeShare,
    airtableViews,
    cardsViews,
    cardsViewShare,
    cardsButtonClicks,
    cardsButtonShare,
    viewSwitches,
    viewSwitchShare,
    topHovered,
    hoverShare,
    anyHoverShare,
    areaClicks,
    mapSearch,
    projectFilter,
    pageTrends,
    org: org
      ? orgLookup(inRange, org, unique, site.viewVidsByPage, site.range)
      : undefined,
  }
}

export interface NewsletterResultRow {
  /** The page the box was on ('Events', 'Training'). */
  name: string
  /** Signups ActiveCampaign took: the confirmation email went out. */
  succeeded: number
  /** Addresses already confirmed on the list: the visitor was told so, as
   *  a success, and nothing was sent. Recorded as a signup error with the
   *  reason 'already_subscribed', but not one. */
  already: number
  /** Submits that showed the visitor an error instead. */
  failed: number
}

export interface NewsletterSignupResults {
  /** Busiest page first. */
  byPage: NewsletterResultRow[]
  /** The errors by what went wrong, most common first. */
  errors: Counted[]
}

/** How the signup boxes' signups through the site ended, per page, and what
 *  went wrong when they didn't. Follows the count mode: unique = one success
 *  per visitor per page per day, and one error per visitor per page per kind
 *  of error per day. Exported for the unit test. */
export function newsletterSignupResults(
  inRange: AnalyticsEvent[],
  unique: boolean
): NewsletterSignupResults {
  const onePerDay = (
    type: string,
    keyOf: (e: AnalyticsEvent) => string
  ): AnalyticsEvent[] => {
    const hits = inRange.filter(e => e.type === type && e.page)
    if (!unique) return hits
    const seen = new Set<string>()
    return hits.filter(e => {
      if (!e.vid) return true
      const t = Date.parse(e.ts)
      const day = Number.isNaN(t) ? '' : dashboardDay(t)
      const key = `${e.vid}\x00${day}\x00${e.page}\x00${keyOf(e)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const succeeded = onePerDay('newsletter_signup_success', () => '')
  const answers = onePerDay('newsletter_signup_error', e => e.source ?? '')
  const already = answers.filter(e => e.source === 'already_subscribed')
  const failed = answers.filter(e => e.source !== 'already_subscribed')
  const rows = new Map<string, NewsletterResultRow>()
  const rowFor = (page: string) => {
    let row = rows.get(page)
    if (!row) {
      row = { name: page, succeeded: 0, already: 0, failed: 0 }
      rows.set(page, row)
    }
    return row
  }
  for (const e of succeeded) rowFor(e.page as string).succeeded++
  for (const e of already) rowFor(e.page as string).already++
  for (const e of failed) rowFor(e.page as string).failed++
  const all = (r: NewsletterResultRow) => r.succeeded + r.already + r.failed
  return {
    byPage: [...rows.values()].sort((a, b) => all(b) - all(a)),
    errors: tally(failed.map(e => newsletterErrorLabel(e.source))),
  }
}

export interface NewsletterArchiveRow {
  /** The newsletter: 'Events', 'Training', 'Funding', 'Updates'. */
  name: string
  /** Views of its past issues page. */
  views: number
  /** Clicks on the page through to an issue, the feed, Substack, and the
   *  resource page (/funding; since 23 October 2026). */
  issueClicks: number
  feedClicks: number
  substackClicks: number
  resourceClicks: number
}

/** The newsletters' past issues pages (/newsletter/<key>): views from
 *  page_view, clicks from newsletter_archive_click, one row per newsletter
 *  with any, busiest first. Follows the count mode: unique = one view per
 *  visitor per page per day, and one click per visitor per link per day.
 *  Exported for the unit test. */
/** When each past issues page went live: Events and Training with PR #685,
 *  deployed 11 October 2026 at about 12:30 UTC; Funding when its first issue
 *  from ActiveCampaign (Issue #24) reached its readers, first listed at
 *  about 17:16 UTC on 21 October 2026. Before then each address was the
 *  site's 404 page, so earlier views don't count. Updates' page exists from
 *  the deploy that moved it (it shows before its first issue), so its time
 *  is that deploy's (17 November 2026, within a few minutes). */
export const PAST_ISSUES_LIVE_SINCE: Readonly<Record<string, number>> = {
  events: Date.parse('2026-10-11T12:30:00Z'),
  training: Date.parse('2026-10-11T12:30:00Z'),
  funding: Date.parse('2026-10-21T17:16:00Z'),
  updates: Date.parse('2026-11-17T09:01:00Z'),
}

export function newsletterArchiveStats(
  inRange: AnalyticsEvent[],
  unique: boolean
): NewsletterArchiveRow[] {
  const rows = new Map<string, NewsletterArchiveRow>()
  const rowFor = (name: string) => {
    let row = rows.get(name)
    if (!row) {
      row = {
        name,
        views: 0,
        issueClicks: 0,
        feedClicks: 0,
        substackClicks: 0,
        resourceClicks: 0,
      }
      rows.set(name, row)
    }
    return row
  }
  const seen = new Set<string>()
  const counts = (e: AnalyticsEvent, what: string) => {
    if (!unique || !e.vid) return true
    const t = Date.parse(e.ts)
    const key = `${e.vid}\x00${Number.isNaN(t) ? '' : dashboardDay(t)}\x00${what}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }
  for (const e of inRange) {
    if (e.type === 'page_view') {
      const m = /^\/newsletter\/(events|training|funding|updates)\/?$/.exec(
        e.page ?? ''
      )
      if (!m) continue
      // A view of the 404 page that stood at the address isn't a view.
      const live = PAST_ISSUES_LIVE_SINCE[m[1]]
      const t = Date.parse(e.ts)
      if (live == null || Number.isNaN(t) || t < live) continue
      const name = m[1][0].toUpperCase() + m[1].slice(1)
      if (counts(e, `view\x00${name}`)) rowFor(name).views++
    } else if (e.type === 'newsletter_archive_click' && e.page) {
      if (!counts(e, `click\x00${e.page}\x00${e.source}\x00${e.label ?? ''}`))
        continue
      const row = rowFor(e.page)
      if (e.source === 'issue') row.issueClicks++
      else if (e.source === 'feed') row.feedClicks++
      else if (e.source === 'substack') row.substackClicks++
      else if (e.source === 'resource') row.resourceClicks++
    }
  }
  return [...rows.values()].sort((a, b) => b.views - a.views)
}

/** The newsletter a past issues page, confirm page or signup belongs to,
 *  by the page it was recorded under. */
const NEWSLETTER_OF_PAGE: Readonly<Record<string, string>> = {
  Events: 'Events',
  Training: 'Training',
  Funding: 'Funding',
  '/newsletter/events': 'Events',
  '/newsletter/training': 'Training',
  '/newsletter/funding': 'Funding',
  '/newsletter/updates': 'Updates',
}

/** Where ActiveCampaign sends a reader once they've pressed "Confirm
 *  subscription" in the email a signup on the site triggers
 *  (src/app/subscribed), per newsletter. */
/** …and, from the newsletters page's combination forms, /subscribed/
 *  events-funding and the like: a confirmation of each newsletter named. */
const CONFIRM_PAGE =
  /^\/subscribed\/((?:events|training|funding|updates)(?:-(?:training|funding|updates))*)\/?$/

/** A confirm page loaded again this soon after the last load of the same
 *  page, in another browser, is the same email's link opened twice: in
 *  October 2026 one confirmation in ten came with a twin from a second
 *  browser 1 to 61 seconds later (an email app's own browser, then the
 *  phone's, or a mail scanner checking the link), never with a signup of its
 *  own. */
const CONFIRM_DOUBLE_OPEN_MS = 2 * 60 * 1000

/** The page views of the confirm pages that count as confirmations: every
 *  one in total mode; in unique mode one per visitor per confirm page in the
 *  range (a reader who presses the link again, that day or later), and none
 *  for a load within CONFIRM_DOUBLE_OPEN_MS of the page's previous load.
 *  Events without a visitor id each count, the double-open rule aside.
 *  Expects a newest-first list, like the rest, and keeps that order.
 *  Exported for the unit test. */
export function confirmLandings(
  views: AnalyticsEvent[],
  unique: boolean
): AnalyticsEvent[] {
  const landings = views.filter(
    e => e.type === 'page_view' && CONFIRM_PAGE.test(e.page ?? '')
  )
  if (!unique) return landings
  const seen = new Set<string>()
  const lastLoad = new Map<string, number>()
  const kept: AnalyticsEvent[] = []
  for (let i = landings.length - 1; i >= 0; i--) {
    const e = landings[i]
    const page = CONFIRM_PAGE.exec(e.page ?? '')![1]
    const t = Date.parse(e.ts)
    const last = lastLoad.get(page)
    if (!Number.isNaN(t)) lastLoad.set(page, t)
    if (last != null && t - last < CONFIRM_DOUBLE_OPEN_MS) continue
    if (e.vid) {
      const key = `${e.vid}\x00${page}`
      if (seen.has(key)) continue
      seen.add(key)
    }
    kept.push(e)
  }
  return kept.reverse()
}

export interface NewslettersPageRow {
  /** 'Events', 'Training', 'Funding', 'Updates'. */
  name: string
  /** Ticked on in a save of the settings, and ticked off. */
  added: number
  dropped: number
  /** Clicks through to its past issues page (Updates, until it moved in
   *  November 2026: to Substack). */
  clicks: number
}

export interface NewslettersPageStats {
  /** Views of /newsletter. */
  views: number
  /** Settings opened from a working "Manage subscriptions" link. */
  opened: number
  /** Links that will never work: a missing or wrong key, a deleted contact. */
  brokenLinks: number
  /** Opens that failed for another reason (ActiveCampaign, the network). */
  openFailures: number
  saves: number
  saveFailures: number
  /** Per newsletter, the ones with anything. */
  rows: NewslettersPageRow[]
}

/** The newsletters page in numbers. Follows the count mode: unique = one
 *  view, open or save per visitor per day (and each newsletter counted once
 *  per visitor per day in its changes and clicks). Exported for the unit
 *  test. */
export function newslettersPageStats(
  inRange: AnalyticsEvent[],
  unique: boolean
): NewslettersPageStats {
  const seen = new Set<string>()
  const counts = (e: AnalyticsEvent, what: string) => {
    if (!unique || !e.vid) return true
    const t = Date.parse(e.ts)
    const key = `${e.vid}\x00${Number.isNaN(t) ? '' : dashboardDay(t)}\x00${what}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }
  const out: NewslettersPageStats = {
    views: 0,
    opened: 0,
    brokenLinks: 0,
    openFailures: 0,
    saves: 0,
    saveFailures: 0,
    rows: [],
  }
  const rows = new Map<string, NewslettersPageRow>()
  const rowFor = (key: string) => {
    const name = key[0].toUpperCase() + key.slice(1)
    let row = rows.get(name)
    if (!row) {
      row = { name, added: 0, dropped: 0, clicks: 0 }
      rows.set(name, row)
    }
    return row
  }
  for (const e of inRange) {
    if (e.type === 'page_view') {
      if (/^\/newsletter\/?$/.test(e.page ?? '') && counts(e, 'view'))
        out.views++
    } else if (e.type === 'newsletter_settings_open') {
      if (!counts(e, `open\x00${e.source}`)) continue
      if (e.source === 'ok') out.opened++
      else if (e.source === 'link_invalid' || e.source === 'not_found')
        out.brokenLinks++
      else out.openFailures++
    } else if (e.type === 'newsletter_settings_save') {
      if (e.source !== 'saved') {
        if (counts(e, `save-failed\x00${e.source}`)) out.saveFailures++
        continue
      }
      if (counts(e, 'save')) out.saves++
      for (const change of (e.label ?? '').split(' ')) {
        const m = /^([+-])(events|training|funding|updates)$/.exec(change)
        if (!m || !counts(e, `change\x00${change}`)) continue
        if (m[1] === '+') rowFor(m[2]).added++
        else rowFor(m[2]).dropped++
      }
    } else if (e.type === 'newsletter_page_click') {
      const m = /^(events|training|funding|updates)$/.exec(e.label ?? '')
      if (m && counts(e, `click\x00${m[1]}`)) rowFor(m[1]).clicks++
    }
  }
  const order = ['Events', 'Training', 'Funding', 'Updates']
  out.rows = [...rows.values()].sort(
    (a, b) => order.indexOf(a.name) - order.indexOf(b.name)
  )
  return out
}

/** Signups ActiveCampaign took on the newsletters page (/newsletter), which
 *  signs up to several newsletters at once: each success names, in
 *  `source`, the newsletters its confirmation email covers ('events+funding'),
 *  the ones a confirmation lands on. Follows the count mode like the boxes'
 *  successes (one per visitor per form per day). */
function newslettersPageSuccesses(
  inRange: AnalyticsEvent[],
  unique: boolean
): AnalyticsEvent[] {
  const seen = new Set<string>()
  return inRange.filter(e => {
    if (e.type !== 'newsletter_signup_success' || e.page !== '/newsletter')
      return false
    if (
      !/^(events|training|funding|updates)(\+(training|funding|updates))*$/.test(
        e.source ?? ''
      )
    )
      return false
    if (!unique || !e.vid) return true
    const t = Date.parse(e.ts)
    const key = `${e.vid}\x00${Number.isNaN(t) ? '' : dashboardDay(t)}\x00${e.source}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export interface NewsletterConfirmRow {
  /** 'Events', 'Training', 'Funding', 'Updates'. */
  name: string
  /** Signups ActiveCampaign took (a link to confirm went out), from the
   *  newsletter's boxes (its resource page and its past issues page) and
   *  from the newsletters page when its confirmation was the one sent. */
  signedUp: number
  /** Readers who landed on the newsletter's confirm page. */
  confirmed: number
}

/** Each newsletter's signups through the site beside its confirmations,
 *  both following the count mode. Exported for the unit test. */
export function newsletterConfirmations(
  inRange: AnalyticsEvent[],
  unique: boolean,
  results: NewsletterSignupResults
): NewsletterConfirmRow[] {
  const rows = new Map<string, NewsletterConfirmRow>()
  const rowFor = (name: string) => {
    let row = rows.get(name)
    if (!row) {
      row = { name, signedUp: 0, confirmed: 0 }
      rows.set(name, row)
    }
    return row
  }
  for (const r of results.byPage) {
    const name = NEWSLETTER_OF_PAGE[r.name]
    if (name && r.succeeded > 0) rowFor(name).signedUp += r.succeeded
  }
  const named = (keys: string) =>
    keys.split(/[+-]/).map(k => k[0].toUpperCase() + k.slice(1))
  for (const e of newslettersPageSuccesses(inRange, unique)) {
    for (const name of named(e.source as string)) rowFor(name).signedUp++
  }
  for (const e of confirmLandings(inRange, unique)) {
    const keys = CONFIRM_PAGE.exec(e.page ?? '')![1]
    for (const name of named(keys)) rowFor(name).confirmed++
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** A view of an issue's web or text version on aisafety.com
 *  (/newsletter/<key>/<issue>, …/text). Those pages run no site scripts, so
 *  the view is counted by the server, from the small image the page loads
 *  (src/app/newsletter/[key]/[issue]/seen): `page` is the newsletter
 *  ('Events'), `label` the issue's address ('week-41-2026'), `source` which
 *  copy ('web' | 'text'), `vid` a salted hash of the reader's address and
 *  browser that changes every day, so nothing can tell who it was. Recorded
 *  by the server only: the public beacon doesn't take this kind. */
export const NEWSLETTER_COPY_VIEW = 'newsletter_copy_view'

export interface NewsletterCopyRow {
  /** 'Events', 'Training', 'Funding', 'Updates'. */
  newsletter: string
  /** The issue's address ('week-41-2026'). */
  issue: string
  web: number
  text: number
}

/** Views of each issue's web and text versions, busiest first. Unique mode
 *  counts a reader once per issue per copy per day; total mode every load.
 *  Exported for the unit test. */
export function newsletterCopyViews(
  inRange: AnalyticsEvent[],
  unique: boolean
): NewsletterCopyRow[] {
  const rows = new Map<string, NewsletterCopyRow>()
  const seen = new Set<string>()
  for (const e of inRange) {
    if (e.type !== NEWSLETTER_COPY_VIEW || !e.page || !e.label) continue
    if (e.source !== 'web' && e.source !== 'text') continue
    const id = `${e.page}\x00${e.label}`
    if (unique && e.vid) {
      const t = Date.parse(e.ts)
      const key = `${e.vid}\x00${Number.isNaN(t) ? '' : dashboardDay(t)}\x00${id}\x00${e.source}`
      if (seen.has(key)) continue
      seen.add(key)
    }
    let row = rows.get(id)
    if (!row) {
      row = { newsletter: e.page, issue: e.label, web: 0, text: 0 }
      rows.set(id, row)
    }
    row[e.source]++
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.web + b.text - (a.web + a.text) || b.issue.localeCompare(a.issue)
  )
}

export interface NewsletterLinkRow {
  /** What was clicked: "Funding page's box" or "Footer · AI Safety Events". */
  name: string
  /** Where it goes: 'Substack', '/events'. */
  to: string
  clicks: number
}

/** The ways to the newsletters elsewhere on the site, busiest first: the
 *  signup box's card link from when /funding's box handed off to Substack
 *  (the card opened the newsletter there to read first; newsletter_view,
 *  no longer sent since the Funding move), and the
 *  footer's Newsletters column. Unique mode counts a visitor once per link
 *  per day. Exported for the unit test. */
export function newsletterLinkClicks(
  inRange: AnalyticsEvent[],
  unique: boolean
): NewsletterLinkRow[] {
  const rows = new Map<string, NewsletterLinkRow>()
  const seen = new Set<string>()
  const where = (url: string | undefined) => {
    if (!url) return ''
    if (url.startsWith('/')) return url.split(/[?#]/)[0]
    try {
      const u = new URL(url)
      if (/(^|\.)substack\.com$/.test(u.hostname)) return 'Substack'
      if (/(^|\.)aisafety\.com$/.test(u.hostname)) return u.pathname
      return u.hostname.replace(/^www\./, '')
    } catch {
      return url
    }
  }
  for (const e of inRange) {
    let name: string
    let to: string
    if (e.type === 'newsletter_view' && e.page) {
      name = `${e.page} page's box`
      to = 'Substack'
    } else if (
      e.type === 'footer_click' &&
      e.source === 'Newsletters' &&
      e.label
    ) {
      name = `Footer · ${e.label}`
      to = where(e.url)
    } else continue
    if (unique && e.vid) {
      const t = Date.parse(e.ts)
      const key = `${e.vid}\x00${Number.isNaN(t) ? '' : dashboardDay(t)}\x00${name}`
      if (seen.has(key)) continue
      seen.add(key)
    }
    const row = rows.get(name) ?? { name, to, clicks: 0 }
    row.clicks++
    rows.set(name, row)
  }
  return [...rows.values()].sort((a, b) => b.clicks - a.clicks)
}

/** The newsletter a link in one of the emails was in, from the utm tags the
 *  pipeline puts on every aisafety.com link (utm_source=events-newsletter,
 *  utm_campaign=events-2026-week-42; the Events & Training issues on
 *  Substack used events-training-…). Read from a page view's `ref`, the
 *  address the page was on when its beacon went out. Null for any other
 *  address. Exported for the unit test. */
export function newsletterOfRef(
  ref: string | undefined
): { newsletter: string; campaign: string | null } | null {
  if (!ref || !ref.includes('utm_source=')) return null
  let params: URLSearchParams
  try {
    params = new URL(ref).searchParams
  } catch {
    return null
  }
  const m =
    /^(events-training|events|training|funding|updates)-newsletter$/i.exec(
      params.get('utm_source') ?? ''
    )
  if (!m) return null
  return {
    newsletter: NEWSLETTER_OF_UTM[m[1].toLowerCase()],
    campaign: params.get('utm_campaign') || null,
  }
}

const NEWSLETTER_OF_UTM: Readonly<Record<string, string>> = {
  events: 'Events',
  training: 'Training',
  funding: 'Funding',
  updates: 'Updates',
  'events-training': 'Events & Training',
}

/** The page views that start a visit from a newsletter: a page view whose
 *  address carries a newsletter's tags, unless the same visitor's last such
 *  view (from the same newsletter) was under SESSION_GAP_MS before, which
 *  is the same visit reloaded. A view without a visitor id always counts.
 *  Newest first, like the input. Exported for the unit test. */
export function newsletterLandings(views: AnalyticsEvent[]): AnalyticsEvent[] {
  const tagged = views.filter(
    e => e.type === 'page_view' && newsletterOfRef(e.ref) != null
  )
  const last = new Map<string, number>()
  const keep = new Set<AnalyticsEvent>()
  // Oldest first, so each view is judged against the one before it.
  for (let i = tagged.length - 1; i >= 0; i--) {
    const e = tagged[i]
    const t = Date.parse(e.ts)
    if (!e.vid || Number.isNaN(t)) {
      keep.add(e)
      continue
    }
    const key = `${e.vid}\x00${newsletterOfRef(e.ref)!.newsletter}`
    const before = last.get(key)
    if (before == null || t - before >= SESSION_GAP_MS) keep.add(e)
    last.set(key, t)
  }
  return tagged.filter(e => keep.has(e))
}

export interface NewsletterVisitRow {
  /** 'Events', 'Training', 'Funding', 'Updates', 'Events & Training'. */
  name: string
  visits: number
  /** Distinct visitors among them (a visit without a visitor id isn't one). */
  visitors: number
  /** Visits that went on to another page of the site. */
  morePages: number
  /** Visits with a listing click. */
  clicked: number
  /** Listing clicks in those visits. */
  listingClicks: number
}

export interface NewsletterVisits {
  /** Busiest newsletter first. */
  byNewsletter: NewsletterVisitRow[]
  /** The pages viewed in those visits, the first one included, by page name
   *  ('Events') or path. */
  pages: Counted[]
  /** The listings clicked in them. */
  listings: Counted[]
  /** Visits per issue, by the link's utm_campaign. */
  issues: Counted[]
}

/** What visitors who came from a newsletter did: each landing
 *  (newsletterLandings) starts a visit, which runs until the visitor has
 *  been quiet for SESSION_GAP_MS or lands from a newsletter again. A visit
 *  without a visitor id can't be followed, so only its landing page counts.
 *  Every visit counts, whatever the count mode. Exported for the unit test. */
export function newsletterVisits(inRange: AnalyticsEvent[]): NewsletterVisits {
  const landings = newsletterLandings(
    inRange.filter(e => e.type === 'page_view')
  )
  const rows = new Map<string, NewsletterVisitRow>()
  const people = new Map<string, Set<string>>()
  const pages: string[] = []
  const listings: string[] = []
  const issues: string[] = []
  const pageOf = (e: AnalyticsEvent) =>
    PAGE_NAME_BY_PATH[e.page ?? ''] ?? e.page ?? ''
  // Each landing visitor's events, oldest first.
  const byVid = new Map<string, AnalyticsEvent[]>()
  for (const e of landings) if (e.vid) byVid.set(e.vid, [])
  for (let i = inRange.length - 1; i >= 0; i--) {
    const e = inRange[i]
    if (e.vid) byVid.get(e.vid)?.push(e)
  }
  const starts = new Set(landings)
  for (const landing of [...landings].reverse()) {
    const { newsletter, campaign } = newsletterOfRef(landing.ref)!
    let row = rows.get(newsletter)
    if (!row) {
      row = {
        name: newsletter,
        visits: 0,
        visitors: 0,
        morePages: 0,
        clicked: 0,
        listingClicks: 0,
      }
      rows.set(newsletter, row)
      people.set(newsletter, new Set())
    }
    row.visits++
    if (campaign) issues.push(campaign)
    const first = pageOf(landing)
    pages.push(first)
    if (!landing.vid) continue
    people.get(newsletter)!.add(landing.vid)
    const events = byVid.get(landing.vid)!
    let at = events.indexOf(landing)
    let prev = Date.parse(landing.ts)
    let more = false
    let clicks = 0
    for (at++; at < events.length; at++) {
      const e = events[at]
      const t = Date.parse(e.ts)
      if (starts.has(e) || (!Number.isNaN(t) && t - prev >= SESSION_GAP_MS))
        break
      if (!Number.isNaN(t)) prev = t
      if (e.type === 'page_view') {
        const p = pageOf(e)
        pages.push(p)
        if (p !== first) more = true
      } else if (
        e.type === 'listing_click' &&
        e.page != null &&
        LISTING_PAGES.has(e.page)
      ) {
        clicks++
        listings.push(listingMember(e))
      }
    }
    if (more) row.morePages++
    if (clicks > 0) row.clicked++
    row.listingClicks += clicks
  }
  for (const [name, row] of rows) row.visitors = people.get(name)!.size
  return {
    byNewsletter: [...rows.values()].sort((a, b) => b.visits - a.visits),
    pages: tally(pages),
    listings: tally(listings),
    issues: tally(issues),
  }
}

// ---------------------------------------------------------------------------
// Org lookup (the dashboard's Org lookup tab)
// ---------------------------------------------------------------------------

/** One of the org's listings: a dashboard row (page + label), as on the page
 *  tabs, so its click count reconciles with that page's Top listings. */
export interface OrgListingRow {
  /** Row key (page + '\0' + label). */
  key: string
  /** Short id for leaving the row out (?x=). */
  hash: string
  name: string
  page: string
  /** Resource-page clicks on the listing (cards, featured slots, map pins),
   *  following the count mode. */
  clicks: number
  /** Distinct visitors who clicked it on its page vs the page's visitors. */
  share: VisitorShare
  /** Map tooltip dwells (Map, Communities) and Field map search picks,
   *  following the count mode. */
  hovers: number
  picks: number
  /** Clicked at least once in a featured slot. */
  featured: boolean
  url?: string
  /** Airtable logo when one is known, else null (the dashboard falls back to
   *  the website's favicon). */
  logo: string | null
  why: MatchReason
  /** On the site right now. */
  live: boolean
}

export interface OrgDestinationRow {
  key: string
  /** The clicked result's title, or its url when none was recorded. */
  name: string
  url: string
  where: 'Site search' | 'Chatbot'
  count: number
}

export interface OrgSearchRow {
  key: string
  term: string
  where: 'Site search' | 'Map search'
  count: number
}

export interface OrgLookupData {
  query: string
  orgName: string
  tooBroad: { listings: number; websites: number } | null
  failedPages: string[]
  /** Catalog listings the search matched, past ones included, whether or
   *  not they had any activity in range. */
  matched: number
  /** Distinct visitors who clicked through to any of the listings (from a
   *  resource page, site search, or the chatbot); vid-less clicks count once
   *  each. Ignores the count mode. */
  visitors: number
  /** Those clicks, following the count mode. */
  clicks: number
  rows: OrgListingRow[]
  /** Rows (and catalog listings) Bryce left out, for the Put back links. */
  leftOut: { hash: string; page: string; name: string }[]
  /** The clicks by how visitors reached the listing; sums to `clicks`. */
  reached: Counted[]
  destinations: OrgDestinationRow[]
  searches: OrgSearchRow[]
  /** Clicks (count mode) per UTC day, or per week from Monday when the range
   *  is longer than SERIES_DAILY_MAX_DAYS. `start` is the bucket's first
   *  day, YYYY-MM-DD; `days` is set on a week only partly inside the range
   *  (the first and the current one, usually): how many of its days are. */
  series: { start: string; count: number; days?: number }[]
  seriesUnit: 'day' | 'week'
  /** Pages with resource-page clicks, busiest first. */
  clickedPages: string[]
}

/** Longest range drawn one bar per day (a month, 30 days, or less); longer
 *  ranges get a bar per week, since 90 bars a quarter read as noise. */
const SERIES_DAILY_MAX_DAYS = 31

const ORG_REACHED_ORDER = [
  'Cards',
  'Featured slot',
  'Map pins',
  'Homepage',
  'Site search',
  'Chatbot',
]

/** Everything the dashboard holds on one org's listings. One pass to decide
 *  which rows match and collect the candidates, one to count them; no extra
 *  reads. Never mutates the (shared, cached) events. Exported for the unit
 *  test. */
export function orgLookup(
  inRange: AnalyticsEvent[],
  spec: OrgSpec,
  unique: boolean,
  viewVidsByPage: Map<string, Set<string>>,
  range: DateRange,
  now = Date.now()
): OrgLookupData {
  const base = {
    query: spec.query,
    orgName: spec.orgName,
    tooBroad: spec.tooBroad,
    failedPages: spec.failedPages,
    matched: spec.entries.size,
  }
  if (spec.tooBroad || !spec.norm)
    return {
      ...base,
      visitors: 0,
      clicks: 0,
      rows: [],
      leftOut: [],
      reached: [],
      destinations: [],
      searches: [],
      series: [],
      seriesUnit: 'day',
      clickedPages: [],
    }

  // Event addresses come from the public beacon (anything, up to 600
  // characters), so only those on a host the org could own are parsed and
  // remembered; quickHost is plain string work.
  const urlHosts = new Set<string>()
  for (const u of spec.urls) urlHosts.add(hostPart(u))
  const cleanMemo = new Map<string, string | null>()
  const clean = (url: string | undefined) => {
    if (!url) return null
    let c = cleanMemo.get(url)
    if (c === undefined) {
      c = cleanUrl(url)
      cleanMemo.set(url, c)
    }
    return c
  }
  const onSpread = (host: string | null) =>
    spec.hosts.size > 0 && spreadsTo(spec, host)

  // Pass 1: which rows are the org's, and the candidate events.
  const why = new Map<string, MatchReason | null>()
  const rowCands: { e: AnalyticsEvent; key: string }[] = []
  const destCands: AnalyticsEvent[] = []
  const queryCands: AnalyticsEvent[] = []
  for (const e of inRange) {
    const isRow =
      (e.type === 'listing_click' && !!e.page && LISTING_PAGES.has(e.page)) ||
      (e.type === 'listing_hover' && !!e.page) ||
      e.type === 'map_search_pick'
    if (isRow) {
      const page = e.page ?? 'Map'
      const label = listingMember(e)
      const key = rowKey(page, label)
      rowCands.push({ e, key })
      let w = why.get(key)
      if (w === undefined) {
        w =
          spec.entries.get(key)?.why ??
          (labelMatches(page, label, spec.norm, spec.compact) ? 'name' : null)
        why.set(key, w)
      }
      if (w) continue
      const byId = e.listingId ? spec.ids.get(e.listingId) : undefined
      const host = quickHost(e.url)
      const byUrl =
        host != null &&
        ((page !== 'Jobs' && onSpread(host)) ||
          (urlHosts.has(host) && spec.urls.has(clean(e.url) ?? '')))
      if (byId || byUrl) why.set(key, byId ?? 'website')
    } else if (
      (e.type === 'search_click' && e.source !== 'page') ||
      e.type === 'chatbot_click'
    ) {
      if (quickHost(e.url)) destCands.push(e)
    } else if (
      (e.type === 'search_query' || e.type === 'map_search_query') &&
      e.query
    ) {
      queryCands.push(e)
    }
  }

  // Pass 2: count the matched rows.
  interface Acc {
    page: string
    name: string
    clicks: AnalyticsEvent[]
    hovers: AnalyticsEvent[]
    picks: AnalyticsEvent[]
    url?: string
    listingId?: string
    live: boolean
  }
  const accs = new Map<string, Acc>()
  const leftOut = new Map<
    string,
    { hash: string; page: string; name: string }
  >()
  const leftOutUrls = new Set(spec.leftOutUrls)
  const leftOutIds = new Set(spec.leftOutIds)
  const rowUrls = new Set<string>()
  for (const { e, key } of rowCands) {
    if (!why.get(key)) continue
    const page = e.page ?? 'Map'
    const name = listingMember(e)
    if (spec.leftOut.has(rowHash(page, name))) {
      if (!leftOut.has(key))
        leftOut.set(key, { hash: rowHash(page, name), page, name })
      const c = clean(e.url)
      if (c) leftOutUrls.add(c)
      // Unless a kept listing has the same record (a homepage card and its
      // program): its chatbot cards still count.
      if (e.listingId && !spec.ids.has(e.listingId)) leftOutIds.add(e.listingId)
      continue
    }
    let acc = accs.get(key)
    if (!acc) {
      // The homepage's own cards are written into the page, not read from
      // a getter, so the catalog can't say they've gone: never flag them.
      acc = {
        page,
        name,
        clicks: [],
        hovers: [],
        picks: [],
        live: page === 'Home',
      }
      accs.set(key, acc)
    }
    if (e.type === 'listing_click') acc.clicks.push(e)
    else if (e.type === 'listing_hover') acc.hovers.push(e)
    else acc.picks.push(e)
    // Newest first, so the first url / id seen is the most recent.
    acc.url ??= e.url
    acc.listingId ??= e.listingId
    if (
      (e.listingId && spec.liveIds.has(e.listingId)) ||
      spec.liveKeys.has(key)
    )
      acc.live = true
    const c = clean(e.url)
    if (c) rowUrls.add(c)
  }
  for (const l of spec.leftOutEntries)
    if (!leftOut.has(l.key))
      leftOut.set(l.key, {
        hash: rowHash(l.page, l.name),
        page: l.page,
        name: l.name,
      })
  const rowHosts = new Set<string>()
  for (const u of rowUrls) rowHosts.add(hostPart(u))

  const dedupe = (events: AnalyticsEvent[]) =>
    unique ? uniqueClicks(events) : events
  const reached = new Map<string, number>()
  const bump = (bucket: string) =>
    reached.set(bucket, (reached.get(bucket) ?? 0) + 1)
  const counted: AnalyticsEvent[] = []
  // Every click before the count mode's dedupe, for the visitor count.
  // Counted, not kept: a flood on one listing mustn't cost memory twice.
  const visitorIds = new Set<string>()
  let anonClicks = 0
  const seeClick = (e: AnalyticsEvent) => {
    if (e.vid) visitorIds.add(e.vid)
    else anonClicks++
  }
  const clicksByPage = new Map<string, number>()
  const rows: OrgListingRow[] = []
  for (const [key, a] of accs) {
    const clicks = dedupe(a.clicks)
    for (const e of clicks) {
      bump(
        e.page === 'Home'
          ? 'Homepage'
          : e.position?.startsWith('F')
            ? 'Featured slot'
            : e.source === 'map'
              ? 'Map pins'
              : 'Cards'
      )
      counted.push(e)
    }
    const vids = new Set<string>()
    for (const e of a.clicks) {
      seeClick(e)
      if (e.vid) vids.add(e.vid)
    }
    if (clicks.length)
      clicksByPage.set(a.page, (clicksByPage.get(a.page) ?? 0) + clicks.length)
    const entry = spec.entries.get(key)
    rows.push({
      key,
      hash: rowHash(a.page, a.name),
      name: a.name,
      page: a.page,
      clicks: clicks.length,
      share: {
        name: key,
        active: vids.size,
        visitors: viewVidsByPage.get(a.page)?.size ?? 0,
      },
      hovers: dedupe(a.hovers).length,
      picks: dedupe(a.picks).length,
      featured: a.clicks.some(e => e.position?.startsWith('F')),
      url: a.url ?? entry?.url,
      logo:
        entry?.logo ??
        spec.logoByKey.get(key) ??
        (a.listingId ? spec.logoById.get(a.listingId) : undefined) ??
        null,
      why: why.get(key) as MatchReason,
      live: a.live,
    })
  }
  // The org's live listings nobody clicked in range still belong in the list.
  for (const [key, entry] of spec.entries) {
    if (accs.has(key) || !entry.live) continue
    rows.push({
      key,
      hash: rowHash(entry.page, entry.name),
      name: entry.name,
      page: entry.page,
      clicks: 0,
      share: {
        name: key,
        active: 0,
        visitors: viewVidsByPage.get(entry.page)?.size ?? 0,
      },
      hovers: 0,
      picks: 0,
      featured: false,
      url: entry.url,
      logo: entry.logo,
      why: entry.why,
      live: true,
    })
  }
  rows.sort(
    (a, b) =>
      b.clicks - a.clicks ||
      b.hovers + b.picks - (a.hovers + a.picks) ||
      a.name.localeCompare(b.name)
  )

  // Clicks through from site search and the chatbot. They carry the page the
  // visitor was on, not the listing's, so they're matched by address (or a
  // chatbot card's record id) and counted apart from the rows.
  const seen = new Set<string>()
  const dests = new Map<string, OrgDestinationRow>()
  for (const e of destCands) {
    const host = quickHost(e.url) as string
    const cardId =
      e.type === 'chatbot_click' && e.listingId
        ? stripIdPrefix(e.listingId)
        : null
    // A card naming a left-out listing stays out, whatever its address.
    if (cardId && leftOutIds.has(cardId)) continue
    const byId = cardId != null && spec.ids.has(cardId)
    const isJob =
      e.type === 'search_click'
        ? e.source === 'job'
        : (e.listingId?.startsWith('job:') ?? false)
    const ownHost = urlHosts.has(host) || rowHosts.has(host)
    const spread = !isJob && onSpread(host)
    if (!byId && !ownHost && !spread) continue
    const c = clean(e.url)
    if (!c) continue
    const known = spec.urls.has(c) || rowUrls.has(c)
    if (!byId && !known && !spread) continue
    // An address only left-out listings have stays out; one a kept listing
    // shares (the Field map org and its program on one homepage) stays in.
    if (leftOutUrls.has(c) && !byId && !known) continue
    const where = e.type === 'search_click' ? 'Site search' : 'Chatbot'
    seeClick(e)
    if (unique && e.vid) {
      const t = Date.parse(e.ts)
      const k = `${e.vid}\x00${Number.isNaN(t) ? '' : dashboardDay(t)}\x00${where}\x00${c}`
      if (seen.has(k)) continue
      seen.add(k)
    }
    counted.push(e)
    bump(where)
    const dk = `${where}\x00${c}`
    const d = dests.get(dk)
    if (d) d.count++
    // Newest first: the first click names the row.
    else
      dests.set(dk, {
        key: dk,
        name: e.label || (e.url as string),
        url: e.url as string,
        where,
        count: 1,
      })
  }

  // What visitors typed into the two search boxes that names the org.
  const queryCounts = new Map<string, OrgSearchRow>()
  const queryMatch = new Map<string, boolean>()
  const queryVids = new Set<string>()
  for (const e of queryCands) {
    const term = (e.query as string).trim().toLowerCase()
    let m = queryMatch.get(term)
    if (m === undefined) {
      m = matchesNorm(normText(term), spec.norm, spec.compact)
      queryMatch.set(term, m)
    }
    if (!m) continue
    const where = e.type === 'search_query' ? 'Site search' : 'Map search'
    const k = `${where}\x00${term}`
    if (unique && e.vid) {
      if (queryVids.has(`${k}\x00${e.vid}`)) continue
      queryVids.add(`${k}\x00${e.vid}`)
    }
    const row = queryCounts.get(k)
    if (row) row.count++
    else queryCounts.set(k, { key: k, term, where, count: 1 })
  }

  // inRange is newest first, so its last event is the oldest data there is.
  const oldest = inRange.length
    ? Date.parse(inRange[inRange.length - 1].ts)
    : NaN
  const { series, unit } = clicksSeries(counted, range, now, oldest)
  return {
    ...base,
    visitors: visitorIds.size + anonClicks,
    clicks: counted.length,
    rows,
    leftOut: [...leftOut.values()],
    reached: ORG_REACHED_ORDER.filter(b => reached.has(b)).map(name => ({
      name,
      count: reached.get(name) as number,
    })),
    destinations: [...dests.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    ),
    searches: [...queryCounts.values()].sort(
      (a, b) => b.count - a.count || a.term.localeCompare(b.term)
    ),
    series,
    seriesUnit: unit,
    clickedPages: [...clicksByPage.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([page]) => page),
  }
}

/** The host at the front of a cleanUrl() result. */
function hostPart(cleaned: string): string {
  const i = cleaned.search(/[/?]/)
  return i === -1 ? cleaned : cleaned.slice(0, i)
}

/** Clicks per UTC day (or per week, from Monday, for long ranges), every
 *  bucket from the range's start to the earlier of its end and now. The
 *  start never goes back before the oldest event read (`oldest`), so an
 *  open range, or a typed date far in the past, draws only days there's
 *  data for. Empty when there's nothing to draw. Shared by the Org lookup
 *  and the job board's page (jobs-source.ts). */
export function clicksSeries(
  clicks: AnalyticsEvent[],
  { startMs, endMs }: DateRange,
  now: number,
  oldest: number
): {
  series: { start: string; count: number; days?: number }[]
  unit: 'day' | 'week'
} {
  // Nothing read in range means nothing to draw.
  if (!Number.isFinite(oldest)) return { series: [], unit: 'day' }
  const end = Math.min(endMs ?? now, now)
  const start = startMs != null ? Math.max(startMs, oldest) : oldest
  if (!Number.isFinite(end) || start > end) return { series: [], unit: 'day' }
  // Day boundaries by arithmetic: the dashboard's zone is UTC (DASHBOARD_TZ).
  const dayMs = (t: number) => Math.floor(t / 86_400_000) * 86_400_000
  const firstDay = dayMs(start)
  const lastDay = dayMs(end)
  const unit =
    (lastDay - firstDay) / 86_400_000 + 1 > SERIES_DAILY_MAX_DAYS
      ? 'week'
      : 'day'
  const bucketOf = (t: number) => {
    const d = dayMs(t)
    if (unit === 'day') return d
    return d - ((new Date(d).getUTCDay() + 6) % 7) * 86_400_000
  }
  const counts = new Map<number, number>()
  for (const e of clicks) {
    const t = Date.parse(e.ts)
    if (Number.isNaN(t)) continue
    const b = bucketOf(t)
    counts.set(b, (counts.get(b) ?? 0) + 1)
  }
  const step = unit === 'day' ? 86_400_000 : 7 * 86_400_000
  const series: { start: string; count: number; days?: number }[] = []
  for (let b = bucketOf(firstDay); b <= lastDay; b += step) {
    // A week cut off by the range's start or end (or by today).
    const days =
      unit === 'week'
        ? (Math.min(b + 6 * 86_400_000, lastDay) - Math.max(b, firstDay)) /
            86_400_000 +
          1
        : 1
    series.push({
      start: dashboardDay(b),
      count: counts.get(b) ?? 0,
      ...(unit === 'week' && days < 7 && { days }),
    })
  }
  return { series, unit }
}

/** What a newsletter_signup_error's reason (`source`) means, in words. */
export function newsletterErrorLabel(reason: string | undefined): string {
  if (!reason) return 'Unknown'
  const http = /^http_(\d{3})$/.exec(reason)
  return (
    NEWSLETTER_ERROR_LABEL[reason] ??
    (http ? `Site error (HTTP ${http[1]})` : reason)
  )
}

/** Page paths as their resource-page analytics names, so page views line up
 *  with the names listing clicks already use ('/funding' and 'Funding' are the
 *  same interest). Unknown paths pass through as-is. */
export const PAGE_NAME_BY_PATH: Record<string, string> = {
  '/': 'Home',
  '/map': 'Map',
  '/communities': 'Communities',
  '/self-study': 'Self-study',
  '/jobs': 'Jobs',
  '/funding': 'Funding',
  '/media-channels': 'Media channels',
  '/advisors': 'Advisors',
  '/projects': 'Projects',
  '/founders': 'Founders',
  '/events-and-training': 'Events & training',
  // The split successors of /events-and-training — mapped ahead of launch so
  // their views are named from the first day they exist.
  '/events': 'Events',
  '/training': 'Training',
  '/donation-guide': 'Donation guide',
  '/about': 'About',
  '/poster-map': 'Poster map',
}

/** The visits panel: page views bucketed by page. */
function visitsData(
  inRange: AnalyticsEvent[],
  unique: boolean,
  firstSeen: Map<string, number>,
  startMs: number | null,
  viewVidsByPage: Map<string, Set<string>>
): Omit<VisitsData, 'robotsLeftOut'> {
  const views = inRange.filter(e => e.type === 'page_view')
  const { byVid, anon } = visitsByVisitor(views)

  // Returning = visited before this period, or came back within it. "Before"
  // is the first-seen record predating the range start; with no start (All
  // time) nothing can predate it, and only within-range returns count. A
  // visitor with no first-seen record was never written to the store before
  // their first event in range (or the backfill hasn't run), so they're new.
  // Within-range visits are sessions of ANY activity, not just page views, so
  // a visit from before page-view tracking (a June 2026 listing click) still
  // counts as a visit over ranges that include it — consistent with "before",
  // which any event type satisfies.
  const sessions = visitsByVisitor(inRange).byVid
  const returning = new Set<string>()
  for (const vid of byVid.keys()) {
    const seen = firstSeen.get(vid)
    const before = startMs != null && seen != null && seen < startMs
    if (before || (sessions.get(vid) ?? 1) >= 2) returning.add(vid)
  }
  const returningShareByPage: VisitorShare[] = [...viewVidsByPage.entries()]
    .map(([name, vids]) => ({
      name,
      active: [...vids].filter(v => returning.has(v)).length,
      visitors: vids.size,
    }))
    .sort((a, b) => b.visitors - a.visitors)

  let visitCount = anon
  for (const visits of byVid.values()) visitCount += visits
  return {
    byPage: tallyBy(
      views,
      e => (e.page ? (PAGE_NAME_BY_PATH[e.page] ?? e.page) : 'Unknown'),
      unique
    ),
    totalViews: views.length,
    uniqueVisitors: uniqueUsers(views),
    visitCount,
    newVisitors: byVid.size - returning.size + anon,
    returningVisitors: returning.size,
    returningShareByPage,
  }
}

/** A returning visitor starts a new visit after this much inactivity. */
const SESSION_GAP_MS = 30 * 60_000

/** Browsing sessions among the given events, per visitor: each visitor's
 *  events are grouped, and a gap of SESSION_GAP_MS or more starts a new visit.
 *  Events with no visitor id (private browsing) can't be grouped, so each
 *  counts as its own visit (`anon`) — same spirit as uniqueUsers. Fed page
 *  views for the Visits tile, and every event type for the new/returning
 *  split. */
function visitsByVisitor(views: AnalyticsEvent[]): {
  byVid: Map<string, number>
  anon: number
} {
  const timesByVid = new Map<string, number[]>()
  let anon = 0
  for (const e of views) {
    if (!e.vid) {
      anon++
      continue
    }
    const t = Date.parse(e.ts)
    if (Number.isNaN(t)) continue
    const times = timesByVid.get(e.vid) ?? []
    times.push(t)
    timesByVid.set(e.vid, times)
  }
  const byVid = new Map<string, number>()
  for (const [vid, times] of timesByVid) {
    times.sort((a, b) => a - b)
    let visits = 1
    for (let i = 1; i < times.length; i++) {
      if (times[i] - times[i - 1] >= SESSION_GAP_MS) visits++
    }
    byVid.set(vid, visits)
  }
  return { byVid, anon }
}

/** The interest an event expresses, for the correlations table: the page it
 *  belongs to (viewed, or clicked a listing on), with 'Chatbot' and 'Search'
 *  as interests of their own. Home isn't an interest — nearly everyone passes
 *  through it, so its pairs say nothing. Listing clicks reach back to 20 June
 *  2026, so pairs have history even though page views only started on 15 July
 *  2026. */
function interestOf(e: AnalyticsEvent): string | undefined {
  if (e.type === 'page_view')
    return e.page && e.page !== '/'
      ? (PAGE_NAME_BY_PATH[e.page] ?? e.page)
      : undefined
  if (e.type === 'listing_click')
    return e.page && LISTING_PAGES.has(e.page) ? e.page : undefined
  if (e.type.startsWith('chatbot')) return 'Chatbot'
  if (e.type.startsWith('search')) return 'Search'
  // Using the map's search box is engaging with the map.
  if (e.type.startsWith('map_search')) return 'Map'
  return undefined
}

/** Cross-interest overlaps: for every pair of interests, how many visitors
 *  engaged with both. Needs the anonymous visitor id, so events without one
 *  (private browsing) can't contribute. Pairs seen only once are noise and
 *  dropped. */
function correlations(inRange: AnalyticsEvent[]): CorrelationRow[] {
  const byVid = new Map<string, Set<string>>()
  for (const e of inRange) {
    if (!e.vid) continue
    const interest = interestOf(e)
    if (!interest) continue
    const set = byVid.get(e.vid) ?? new Set<string>()
    set.add(interest)
    byVid.set(e.vid, set)
  }

  const totals = new Map<string, number>()
  const pairs = new Map<string, number>()
  for (const set of byVid.values()) {
    const interests = [...set].sort()
    for (const i of interests) totals.set(i, (totals.get(i) ?? 0) + 1)
    for (let x = 0; x < interests.length; x++) {
      for (let y = x + 1; y < interests.length; y++) {
        const key = `${interests[x]}\n${interests[y]}`
        pairs.set(key, (pairs.get(key) ?? 0) + 1)
      }
    }
  }

  return [...pairs.entries()]
    .filter(([, both]) => both >= 2)
    .map(([key, both]) => {
      const [a, b] = key.split('\n')
      return {
        a,
        b,
        both,
        aTotal: totals.get(a) ?? 0,
        bTotal: totals.get(b) ?? 0,
      }
    })
    .sort((p, q) => q.both - p.both)
    .slice(0, 100)
}

/** The page a chatbot event happened on: the explicitly stamped page when the
 *  event carries one (from 15 July 2026), else the path of the beacon's referer
 *  (which every earlier open still has). */
function chatbotPage(e: AnalyticsEvent): string | undefined {
  if (e.page) return e.page
  if (!e.ref) return undefined
  try {
    return new URL(e.ref).pathname || '/'
  } catch {
    return undefined
  }
}

/** Bucket events by a key, counting either distinct users per bucket (matching
 *  the funnel's unique-user semantics; events with no visitor id each count
 *  once) or raw events. */
function tallyBy(
  events: AnalyticsEvent[],
  keyOf: (e: AnalyticsEvent) => string,
  unique: boolean
): Counted[] {
  if (!unique) return tally(events.map(keyOf))
  const seen = new Set<string>()
  const counts = new Map<string, number>()
  for (const e of events) {
    const key = keyOf(e)
    if (e.vid) {
      const dedupe = `${key}\n${e.vid}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
    }
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

/** Clicked-out destinations bucketed by url, busiest first; the most recent
 *  click's label (event lists are newest-first) names the row when one was
 *  recorded. In unique mode each visitor counts once per destination.
 *  `sourceIsType` is set by the search panels, whose clicks carry the result's
 *  type in `source` — the first (newest) one seen becomes the row's
 *  resultType. Chatbot clicks use `source` for something else ('card'/'link'),
 *  so they leave it off. */
function destinationRows(
  clicks: AnalyticsEvent[],
  unique: boolean,
  sourceIsType = false
): ClickDestination[] {
  const byUrl = new Map<string, ClickDestination>()
  const seen = new Set<string>()
  for (const e of clicks) {
    const url = e.url ?? e.label ?? '(unknown)'
    if (unique && e.vid) {
      const dedupe = `${url}\n${e.vid}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
    }
    const g = byUrl.get(url) ?? { name: e.label ?? url, url: e.url, count: 0 }
    if (sourceIsType && !g.resultType && e.source) g.resultType = e.source
    g.count += 1
    byUrl.set(url, g)
  }
  return [...byUrl.values()].sort((a, b) => b.count - a.count)
}

/** Distinct page_view visitor ids per page, under the given key — the
 *  Overview tables' resource-page names, or the chatbot table's raw paths.
 *  The "% of visitors" denominators. */
function pageViewVids(
  inRange: AnalyticsEvent[],
  keyOf: (page: string) => string
): Map<string, Set<string>> {
  const byPage = new Map<string, Set<string>>()
  for (const e of inRange) {
    if (e.type !== 'page_view' || !e.page || !e.vid) continue
    const key = keyOf(e.page)
    const set = byPage.get(key) ?? new Set<string>()
    set.add(e.vid)
    byPage.set(key, set)
  }
  return byPage
}

/** "% of visitors" rows for a per-page table: distinct doing-vids per bucket
 *  against the page's distinct page-view visitors. `keyOf` must bucket
 *  exactly like the table the rows join; buckets with no matching page_view
 *  entry (e.g. 'Unknown') get 0 visitors, which renders as a dash. */
function shareRowsByPage(
  hits: AnalyticsEvent[],
  keyOf: (e: AnalyticsEvent) => string,
  views: Map<string, Set<string>>
): VisitorShare[] {
  const vidsByKey = new Map<string, Set<string>>()
  for (const e of hits) {
    if (!e.vid) continue
    const key = keyOf(e)
    const set = vidsByKey.get(key) ?? new Set<string>()
    set.add(e.vid)
    vidsByKey.set(key, set)
  }
  return [...vidsByKey.entries()]
    .map(([name, vids]) => ({
      name,
      active: vids.size,
      visitors: views.get(name)?.size ?? 0,
    }))
    .sort((a, b) => b.active - a.active)
}

/** The Total row's "% of visitors": distinct visitors who did the thing on
 *  any page vs distinct page-view visitors site-wide — both sides count a
 *  visitor once however many pages they touched. */
function siteShare(
  hits: AnalyticsEvent[],
  views: Map<string, Set<string>>
): VisitorShare {
  const active = new Set<string>()
  for (const e of hits) if (e.vid) active.add(e.vid)
  const site = new Set<string>()
  for (const vids of views.values()) for (const v of vids) site.add(v)
  return { name: 'Any page', active: active.size, visitors: site.size }
}

/** The Chatbot tab's event-derived panels. `unique` mirrors the dashboard's
 *  count mode: unique users per bucket, or every event. */
function chatbotPanels(
  inRange: AnalyticsEvent[],
  unique: boolean
): ChatbotPanelData {
  const opens = inRange.filter(e => e.type === 'chatbot_open')
  const clicks = inRange.filter(e => e.type === 'chatbot_click')
  // opensByPage buckets by raw path, so the view denominators must too.
  const views = pageViewVids(inRange, p => p)
  return {
    opensByPage: tallyBy(opens, e => chatbotPage(e) ?? 'Unknown', unique),
    openShareByPage: shareRowsByPage(
      opens,
      e => chatbotPage(e) ?? 'Unknown',
      views
    ),
    siteOpenShare: siteShare(opens, views),
    destinations: destinationRows(clicks, unique),
    repeatUse: chatbotRepeatUse(inRange),
  }
}

/** Did people who tried the chatbot use it again? For each visitor who sent
 *  it a message in range, their in-range activity is split into visits the
 *  same way as the Visits tile (a gap of SESSION_GAP_MS starts a new one), and
 *  everything after the visit they first messaged in counts as coming back. */
export function chatbotRepeatUse(inRange: AnalyticsEvent[]): ChatbotRepeatUse {
  const tried = new Set<string>()
  for (const e of inRange)
    if (e.type === 'chatbot_message' && e.vid) tried.add(e.vid)
  const activity = new Map<string, { t: number; message: boolean }[]>()
  for (const e of inRange) {
    if (!e.vid || !tried.has(e.vid)) continue
    const t = Date.parse(e.ts)
    if (Number.isNaN(t)) continue
    const list = activity.get(e.vid) ?? []
    list.push({ t, message: e.type === 'chatbot_message' })
    activity.set(e.vid, list)
  }
  let cameBack = 0
  let usedAgain = 0
  for (const list of activity.values()) {
    list.sort((a, b) => a.t - b.t)
    let visit = 0
    let firstMessageVisit = -1
    let back = false
    let again = false
    for (let i = 0; i < list.length; i++) {
      if (i > 0 && list[i].t - list[i - 1].t >= SESSION_GAP_MS) visit++
      if (firstMessageVisit === -1) {
        if (list[i].message) firstMessageVisit = visit
      } else if (visit > firstMessageVisit) {
        back = true
        if (list[i].message) {
          again = true
          break
        }
      }
    }
    if (back) cameBack++
    if (again) usedAgain++
  }
  return { tried: tried.size, cameBack, usedAgain }
}

/** Dashboard labels for how the search modal was opened (search_open.source). */
const SEARCH_OPEN_LABEL: Record<string, string> = {
  button: 'Search button',
  'cmd-k': '⌘K shortcut',
  slash: '/ shortcut',
}

/** The Search tab's panels. The funnel always counts unique users; the other
 *  panels follow the dashboard's count mode via `unique`, like the chatbot's.
 *  Queries are grouped lowercased so casings don't split a search across rows.
 *  A search_query without text (not something the site's own beacons send) is
 *  ignored rather than counted as an empty search. */
function searchPanels(
  inRange: AnalyticsEvent[],
  unique: boolean
): SearchPanelData {
  const opens = inRange.filter(e => e.type === 'search_open')
  const queries = inRange.filter(e => e.type === 'search_query' && e.query)
  const clicks = inRange.filter(e => e.type === 'search_click')
  // opensByPage buckets by site page name, so the view denominators must too.
  const views = pageViewVids(inRange, p => PAGE_NAME_BY_PATH[p] ?? p)
  const openPage = (e: AnalyticsEvent) =>
    e.page ? (PAGE_NAME_BY_PATH[e.page] ?? e.page) : 'Unknown'
  return {
    funnel: {
      opened: uniqueUsers(opens),
      searched: uniqueUsers(queries),
      clicked: uniqueUsers(clicks),
    },
    openMethods: tallyBy(
      opens,
      e => SEARCH_OPEN_LABEL[e.source ?? ''] ?? 'Unknown',
      unique
    ),
    opensByPage: tallyBy(opens, openPage, unique),
    openShareByPage: shareRowsByPage(opens, openPage, views),
    siteOpenShare: siteShare(opens, views),
    topQueries: tallyBy(queries, e => e.query!.toLowerCase(), unique),
    noResultQueries: tallyBy(
      queries.filter(e => e.results === 0),
      e => e.query!.toLowerCase(),
      unique
    ),
    destinations: destinationRows(clicks, unique, true),
  }
}

const MAP_SEARCH_OPEN_LABEL: Record<string, string> = {
  button: 'Search button',
  'cmd-f': '⌘F shortcut',
}

/** The Map tab's search-box panels. The funnel always counts unique users;
 *  the tables follow `unique` — picks are deduped like clicks (one per
 *  visitor per listing per day), the rest one per visitor per bucket.
 *  `anyOnPage` is aggregate's "% of the page's visitors" helper, already
 *  bound to the selected page. */
function mapSearchPanels(
  inRange: AnalyticsEvent[],
  unique: boolean,
  anyOnPage: (hits: AnalyticsEvent[], name: string) => VisitorShare | null
): MapSearchPanelData {
  const opens = inRange.filter(e => e.type === 'map_search_open')
  const queries = inRange.filter(e => e.type === 'map_search_query' && e.query)
  const pickHits = inRange.filter(e => e.type === 'map_search_pick')
  const picks = unique ? uniqueClicks(pickHits) : pickHits
  return {
    funnel: {
      opened: uniqueUsers(opens),
      searched: uniqueUsers(queries),
      picked: uniqueUsers(pickHits),
    },
    openShare: anyOnPage(opens, 'Map search'),
    openMethods: tallyBy(
      opens,
      e => MAP_SEARCH_OPEN_LABEL[e.source ?? ''] ?? 'Unknown',
      unique
    ),
    topQueries: tallyBy(queries, e => e.query!.toLowerCase(), unique),
    noResultQueries: tallyBy(
      queries.filter(e => e.results === 0),
      e => e.query!.toLowerCase(),
      unique
    ),
    picked: listingRows(picks),
  }
}

/** The source of a click on a funder in the "Describe your project" results. */
const PROJECT_FILTER_SOURCE = 'project-filter'

/** /funding's "Describe your project" panel. The funnel always counts unique
 *  users; the outcomes follow `unique` like every table. Exported for the unit
 *  test. */
export function projectFilterPanel(
  inRange: AnalyticsEvent[],
  unique: boolean,
  anyOnPage: (hits: AnalyticsEvent[], name: string) => VisitorShare | null
): ProjectFilterPanelData {
  const events = inRange.filter(e => e.type === 'project_filter')
  // Dropping a file on the box uses it without a click into it.
  const opens = events.filter(e =>
    ['open', 'attached', 'file-error'].includes(e.source ?? '')
  )
  const searches = events.filter(e =>
    ['searched', 'limit', 'error'].includes(e.source ?? '')
  )
  const files = events.filter(
    e => e.source === 'attached' || e.source === 'file-error'
  )
  const clicks = inRange.filter(
    e => e.type === 'listing_click' && e.source === PROJECT_FILTER_SOURCE
  )
  return {
    funnel: {
      opened: uniqueUsers(opens),
      searched: uniqueUsers(searches),
      clicked: uniqueUsers(clicks),
    },
    openShare: anyOnPage(opens, 'Describe your project'),
    outcomes: tallyBy(
      searches,
      e =>
        e.source === 'limit'
          ? 'Daily limit reached'
          : e.source === 'error'
            ? 'Didn’t work'
            : e.results
              ? 'Found funders'
              : 'No funders fit',
      unique
    ),
    documents: tallyBy(
      files,
      e =>
        e.source === 'file-error'
          ? 'Couldn’t be attached'
          : e.label === 'pdf'
            ? 'PDF'
            : e.label === 'docx'
              ? 'Word document'
              : 'Text file',
      unique
    ),
  }
}

/** The privacy switch's toggle events bucketed by each browser's latest state:
 *  `off` = the latest toggle turned analytics off, `on` = the latest toggle
 *  turned it back on. Decided per vid by timestamp (ISO strings compare
 *  chronologically), so flip-flopping counts the browser once, under where it
 *  ended up. Vid-less events can't be paired with a later change of mind, so
 *  each counts once under the state it reported. */
function optOutSplit(events: AnalyticsEvent[]): { off: number; on: number } {
  const latestByVid = new Map<string, AnalyticsEvent>()
  let off = 0
  let on = 0
  for (const e of events) {
    if (e.type !== 'analytics_optout' && e.type !== 'analytics_optin') continue
    if (!e.vid) {
      if (e.type === 'analytics_optout') off++
      else on++
      continue
    }
    const prev = latestByVid.get(e.vid)
    if (!prev || e.ts > prev.ts) latestByVid.set(e.vid, e)
  }
  for (const e of latestByVid.values()) {
    if (e.type === 'analytics_optout') off++
    else on++
  }
  return { off, on }
}

/** The Suggestion form panel: how far people got in the form (/suggest), in
 *  that order, and the pages they sent suggestions for. */
export function suggestFormPanel(
  events: readonly AnalyticsEvent[],
  unique: boolean
): { steps: Counted[]; sentFor: Counted[] } {
  const all = events.filter(e => e.type === 'suggest_form')
  const place = (row: Counted) =>
    SUGGEST_FORM_ORDER.indexOf(row.name) + 1 || SUGGEST_FORM_ORDER.length + 1
  return {
    steps: tallyBy(
      all,
      e => SUGGEST_FORM_LABEL[e.source ?? ''] ?? 'Unknown',
      unique
    ).sort((a, b) => place(a) - place(b)),
    sentFor: tallyBy(
      all.filter(e => e.source === 'sent'),
      e => e.label ?? 'Unknown',
      unique
    ),
  }
}

/** The press page's clicks (press_action), per action and per item. Follows
 *  the count mode like the footer's links: unique = one click per visitor per
 *  item per day, and the action rows add up those same clicks. The shares
 *  divide by `pageVids`, the distinct visitors who viewed /media in range.
 *  Exported for the unit test. */
export function pressPanel(
  inRange: AnalyticsEvent[],
  unique: boolean,
  pageVids: ReadonlySet<string> | undefined
): PressPanelData {
  const hits = inRange.filter(
    e => e.type === 'press_action' && e.page === 'Press'
  )
  const clicks = unique ? uniqueClicks(hits) : hits
  const actionOf = (e: AnalyticsEvent) =>
    PRESS_ACTION_LABEL[e.source ?? ''] ?? 'Unknown'
  const byAction = tally(clicks.map(actionOf))
  const visitors = pageVids?.size ?? 0
  return {
    byAction,
    byItem: tally(clicks.map(e => listingMember(e))),
    actionShare: byAction.map(row => ({
      name: row.name,
      active: distinctVids(hits.filter(e => actionOf(e) === row.name)),
      visitors,
    })),
    anyShare: { name: 'Any action', active: distinctVids(hits), visitors },
  }
}

/** Distinct users in a set of events: distinct vids, plus each vid-less event
 *  counted once (can't dedup what we can't identify). */
function uniqueUsers(events: AnalyticsEvent[]): number {
  const seen = new Set<string>()
  let anon = 0
  for (const e of events) {
    if (e.vid) seen.add(e.vid)
    else anon++
  }
  return seen.size + anon
}

/** Events at tail offsets [lo, hi) of one month list, newest first — offset 0
 *  is the list's oldest event. Normal writes only ever prepend at the head, so
 *  tail-relative offsets stay stable and a read can't double-count or skip
 *  events mid-way; events arriving meanwhile land beyond `hi` and are simply
 *  left for the next read.
 *
 *  Read in READ_CHUNK slices, each its OWN request, PARALLEL_SLICES at a time.
 *  Never pipelined: the client sends a pipeline as a single HTTP call, whose
 *  one response would carry every slice at once — recreating exactly the
 *  oversized response the slicing exists to prevent. Hence `db` should be
 *  bulkStore, which doesn't auto-pipeline. */
async function readTail(
  db: Redis,
  key: string,
  lo: number,
  hi: number
): Promise<AnalyticsEvent[]> {
  // Newest (deepest tail offset) slice first.
  const slices: [number, number][] = []
  for (let top = hi; top > lo; top -= READ_CHUNK)
    slices.push([Math.max(lo, top - READ_CHUNK), top])
  const out: AnalyticsEvent[][] = []
  for (let i = 0; i < slices.length; i += PARALLEL_SLICES) {
    out.push(
      ...(await Promise.all(
        slices
          .slice(i, i + PARALLEL_SLICES)
          .map(([a, b]) => db.lrange<AnalyticsEvent>(key, -b, -(a + 1)))
      ))
    )
  }
  return out.flat()
}

/** Every event in the given months, globally newest-first, read in full. */
async function readMonths(
  db: Redis,
  monthsNewestFirst: { month: string; len: number }[]
): Promise<AnalyticsEvent[]> {
  const out: AnalyticsEvent[][] = []
  for (const { month, len } of monthsNewestFirst)
    out.push(await readTail(db, MONTH_KEY_PREFIX + month, 0, len))
  return out.flat()
}

/** Like readMonths, but through the month cache: only events new since this
 *  instance last read a month are downloaded. One list per month, newest month
 *  first. A month's list is the very same array as last time when nothing in
 *  it changed, which is what lets siteViews tell when a view is still current. */
async function readMonthsCached(
  db: Redis,
  monthsNewestFirst: { month: string; len: number }[]
): Promise<AnalyticsEvent[][]> {
  return Promise.all(
    monthsNewestFirst.map(({ month, len }) => {
      const key = `${month}:${len}`
      let read = monthReads.get(key)
      if (!read) {
        read = refreshMonth(db, month, len).finally(() =>
          monthReads.delete(key)
        )
        monthReads.set(key, read)
      }
      return read
    })
  )
}

/** One month's events at `len` long, newest first: the cached copy plus
 *  whatever arrived since, or a full read when there's no usable copy. */
async function refreshMonth(
  db: Redis,
  month: string,
  len: number
): Promise<AnalyticsEvent[]> {
  const key = MONTH_KEY_PREFIX + month
  const cached = monthCache.get(month)
  let events: AnalyticsEvent[]
  if (cached && cached.len <= len && (await stillTail(db, key, cached))) {
    events =
      cached.len === len
        ? cached.events
        : (await readTail(db, key, cached.len, len)).concat(cached.events)
  } else {
    // A full read happens on a server's first dashboard load (each deploy
    // starts fresh ones) and after a hand cleanup. Logged so its cost can be
    // seen in the Vercel logs.
    const t0 = Date.now()
    events = await readTail(db, key, 0, len)
    console.info(
      `[analytics] read ${month} in full: ${len.toLocaleString('en-US')} events in ${Date.now() - t0} ms`
    )
  }
  monthCache.set(month, { len, events })
  trimMonthCache()
  return events
}

/** Whether a cached copy is still the month list's tail: the event at tail
 *  offset n-1 is the newest one the copy holds. */
async function stillTail(
  db: Redis,
  key: string,
  cached: CachedMonth
): Promise<boolean> {
  if (cached.len === 0) return true
  const atEdge = await db.lindex(key, -cached.len)
  return JSON.stringify(atEdge) === JSON.stringify(cached.events[0])
}

/** Drop the oldest cached months until the cache is under its cap, always
 *  keeping the newest. Requests already holding a dropped month keep it. */
function trimMonthCache(): void {
  let total = 0
  for (const c of monthCache.values()) total += c.len
  for (const month of [...monthCache.keys()].sort()) {
    if (total <= MONTH_CACHE_MAX_EVENTS || monthCache.size <= 1) break
    total -= monthCache.get(month)!.len
    monthCache.delete(month)
    dropSiteViewsOf(month)
  }
}

// ─── Site view cache ─────────────────────────────────────────────────────────
// The site-wide half of the dashboard (aggregateSite) is nearly all of the
// work behind a view, and it's the same on every tab. Each server instance
// keeps the ones it has built, so a tab switch, or the dashboard preloading
// its other tabs, only works out the selected page's panels. A view is keyed
// by its date range, count mode and the exact month lists it was built from:
// month lists are replaced, never changed in place, whenever an event arrives
// or a month is re-read, so a new event always means a fresh view and the
// figures are never older than the click.
//
// Only views built from the month cache's own lists are kept, and a view goes
// when the month cache lets go of one of its months. A range bigger than the
// month cache (All time, once the store passes MONTH_CACHE_MAX_EVENTS) has its
// oldest months re-read on every load, so it gets no lasting view: it would
// never be hit again, and would hold its own copy of months the month cache
// dropped to stay within memory. Its loads still share a build while one is
// under way.
interface CachedSiteView {
  builtAt: number
  /** The months it was built from. */
  months: string[]
  view: Promise<SiteView>
}
const siteViews = new Map<string, CachedSiteView>()
// A few ranges and count modes' worth. Each holds its in-range events (the
// month cache's own event objects, not copies) plus the computed panels.
const SITE_VIEWS_MAX = 6
// Past this a view is dropped when the next load comes, even if nothing
// changed.
const SITE_VIEW_MAX_AGE_MS = 10 * 60_000
// A small id per month list, so a cache key can name exact arrays.
const listIds = new WeakMap<AnalyticsEvent[], number>()
let nextListId = 0

function listId(list: AnalyticsEvent[]): number {
  let id = listIds.get(list)
  if (id == null) {
    id = ++nextListId
    listIds.set(list, id)
  }
  return id
}

/** Forget every kept view built from this month (the month cache dropped it). */
function dropSiteViewsOf(month: string): void {
  for (const [k, c] of siteViews)
    if (c.months.includes(month)) siteViews.delete(k)
}

/** The site view for these month lists (newest month first, matching
 *  `wanted`), range and count mode: the kept one, the one already being built,
 *  or a new one from `build`. */
function cachedSiteView(
  wanted: { month: string; len: number }[],
  parts: AnalyticsEvent[][],
  { startMs, endMs }: DateRange,
  unique: boolean,
  build: () => Promise<SiteView>
): Promise<SiteView> {
  const now = Date.now()
  for (const [k, c] of siteViews)
    if (now - c.builtAt > SITE_VIEW_MAX_AGE_MS) siteViews.delete(k)
  const keepable = wanted.every(
    (w, i) => monthCache.get(w.month)?.events === parts[i]
  )
  const key = keepable
    ? [startMs, endMs, unique, ...parts.map(listId)].join('|')
    : [startMs, endMs, unique, ...wanted.map(w => `${w.month}:${w.len}`)].join(
        '|'
      )
  const hit = siteViews.get(key)
  if (hit) return hit.view
  const entry: CachedSiteView = {
    builtAt: now,
    months: wanted.map(w => w.month),
    view: build(),
  }
  siteViews.set(key, entry)
  const drop = () => {
    if (siteViews.get(key) === entry) siteViews.delete(key)
  }
  // A failed build isn't kept: the next load tries again. Nor is one from
  // re-read months, once it's done.
  entry.view.then(keepable ? undefined : drop, drop)
  // Oldest first, as Map keeps insertion order.
  for (const k of siteViews.keys()) {
    if (siteViews.size <= SITE_VIEWS_MAX) break
    siteViews.delete(k)
  }
  return entry.view
}

/** The newest month, if it already holds more than HIGH_TRAFFIC_RATIO times
 *  the whole month before it, given every stored month's event count (any
 *  order). Shared by both backends so the dashboard's warning behaves
 *  identically in dev and prod. */
function highTrafficMonth(
  counts: { month: string; count: number }[]
): DashboardData['highTraffic'] {
  const sorted = [...counts].sort((a, b) => a.month.localeCompare(b.month))
  const latest = sorted[sorted.length - 1]
  const prev = sorted[sorted.length - 2]
  if (!latest || !prev || latest.count <= HIGH_TRAFFIC_RATIO * prev.count)
    return null
  return {
    month: latest.month,
    count: latest.count,
    prevMonth: prev.month,
    prevCount: prev.count,
  }
}

/** Every stored month with its event count, oldest first. The lengths come as
 *  one pipeline of integers — cheap, so callers can afford them for the whole
 *  store (the high-traffic warning and the backfill both need every month). */
async function storedMonths(
  db: Redis
): Promise<{ month: string; len: number }[]> {
  const months = (await db.zrange(MONTHS_KEY, 0, -1)) as string[]
  if (months.length === 0) return []
  const lenPipe = db.pipeline()
  for (const m of months) lenPipe.llen(MONTH_KEY_PREFIX + m)
  const lens = (await lenPipe.exec()) as number[]
  return months.map((month, i) => ({ month, len: lens[i] }))
}

/** Distinct visitor ids among the page views in range — the visitors whose
 *  first-seen timestamps the dashboard needs to split new from returning. */
function viewVidsInRange(
  all: AnalyticsEvent[],
  { startMs, endMs }: DateRange
): string[] {
  const vids = new Set<string>()
  const inside = within({ startMs, endMs })
  for (const e of all) {
    if (e.type !== 'page_view' || !e.vid) continue
    if (inside(e.ts)) vids.add(e.vid)
  }
  return [...vids]
}

/** First-seen epoch ms for the given visitors, from the Redis hash. Looked up
 *  FIRST_SEEN_CHUNK ids per HMGET, a handful of HMGETs per pipeline, pipelines
 *  sequential — so a typical range is one round trip and no single response
 *  outgrows Upstash's limits however many visitors a range has. Visitors with
 *  no record are simply absent from the map. */
async function readFirstSeen(
  db: Redis,
  vids: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const PER_PIPELINE = 10 * FIRST_SEEN_CHUNK
  for (let p0 = 0; p0 < vids.length; p0 += PER_PIPELINE) {
    const pipe = db.pipeline()
    for (
      let i = p0;
      i < Math.min(p0 + PER_PIPELINE, vids.length);
      i += FIRST_SEEN_CHUNK
    ) {
      pipe.hmget<Record<string, number | null>>(
        FIRST_SEEN_KEY,
        ...vids.slice(i, i + FIRST_SEEN_CHUNK)
      )
    }
    const results = (await pipe.exec()) as (Record<
      string,
      number | null
    > | null)[]
    for (const chunk of results) {
      if (!chunk) continue // hmget returns null when every field is missing
      for (const [vid, ms] of Object.entries(chunk)) {
        if (typeof ms === 'number') out.set(vid, ms)
      }
    }
  }
  return out
}

/** First-seen epoch ms per visitor computed from the events themselves — the
 *  dev store's answer (it holds everything in one file) and the backfill's
 *  source of truth. */
function earliestByVid(events: AnalyticsEvent[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const e of events) {
    if (!e.vid) continue
    const t = Date.parse(e.ts)
    if (Number.isNaN(t)) continue
    const cur = out.get(e.vid)
    if (cur == null || t < cur) out.set(e.vid, t)
  }
  return out
}

/** The dashboard fields that come with a view whatever its tab. */
type ViewMeta = Pick<
  DashboardData,
  'oldestTs' | 'highTraffic' | 'firstSeenBackfilled'
>

/** Whether an event came from a preview deployment or a laptop rather than the
 *  live site, judged by the address of the page that sent it (`ref`). Until
 *  writesSharedStore existed (13 October 2026) those landed in the shared
 *  store too: about 770 events in July to September 2026. They stay stored and
 *  are left out of every count. The live site's own *.vercel.app address goes
 *  with them, since no visitor uses it. */
export function fromTestCopy(ref: string | undefined): boolean {
  if (!ref || ref.startsWith('https://aisafety.com/')) return false
  const host = /^https?:\/\/([^/?#]+)/i
    .exec(ref)?.[1]
    .replace(/:\d*$/, '')
    .toLowerCase()
  if (!host) return false
  return (
    host.endsWith('.vercel.app') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '127.0.0.1' ||
    host === '[::1]'
  )
}

/** The months a view reads (newest first) and the stretch before the range
 *  its tiles compare with. That stretch is read too, but only when the store
 *  goes back that far and the extra months fit the month cache: a 90-day
 *  range would otherwise double what every load holds in memory once the
 *  store passes it. Without it the tiles show no "From". */
function readPlan(
  byMonth: { month: string; len: number }[],
  range: DateRange,
  now: number
): { wanted: { month: string; len: number }[]; previous: TrendWindow | null } {
  const months = byMonth.map(b => b.month)
  const pick = (r: DateRange) =>
    withNextMonth(months, r)
      .map(m => byMonth.find(b => b.month === m)!)
      .reverse() // newest first
  const own = pick(range)
  const previous = previousWindow(range, now)
  if (!previous || months.length === 0) return { wanted: own, previous: null }
  if (previous.startMs < monthBounds(months[0]).startMs)
    return { wanted: own, previous: null }
  const both = pick({ startMs: previous.startMs, endMs: range.endMs })
  const events = both.reduce((n, b) => n + b.len, 0)
  if (both.length > own.length && events > MONTH_CACHE_MAX_EVENTS)
    return { wanted: own, previous: null }
  return { wanted: both, previous }
}

/** The site view for a range and count mode from the Redis store, through
 *  the month cache and the site view cache, plus the store-wide fields. */
async function loadSiteView(
  db: Redis,
  range: DateRange,
  unique: boolean
): Promise<{ site: SiteView; meta: ViewMeta }> {
  // All stored months, oldest first, with lengths (so the near-cap warning
  // covers the whole store); only the months the range (and the stretch the
  // tiles compare it with) touches have their events read. The oldest month
  // also tells us how far back the data goes.
  const byMonth = await storedMonths(db)
  const months = byMonth.map(b => b.month)
  const now = Date.now()
  const { wanted, previous } = readPlan(byMonth, range, now)
  const [parts, oldestEvent, backfilled] = await Promise.all([
    readMonthsCached(bulkStore ?? db, wanted),
    months.length > 0
      ? (db.lindex(
          MONTH_KEY_PREFIX + months[0],
          -1
        ) as Promise<AnalyticsEvent | null>)
      : null,
    db.exists(FIRST_SEEN_BACKFILLED_KEY),
  ])
  const site = await cachedSiteView(wanted, parts, range, unique, async () => {
    // Only here, on the shared store: a laptop's own file is all localhost.
    const all = parts.flat().filter(e => !fromTestCopy(e.ref))
    // Which of the range's visitors were around before it began. Skipped
    // for an open-ended range: nothing can predate "All time".
    const firstSeen =
      range.startMs != null
        ? await readFirstSeen(db, viewVidsInRange(all, range))
        : new Map<string, number>()
    return aggregateSite(all, range, unique, firstSeen, previous, now)
  })
  return {
    site,
    meta: {
      oldestTs: oldestEvent?.ts,
      highTraffic: highTrafficMonth(
        byMonth.map(b => ({ month: b.month, count: b.len }))
      ),
      firstSeenBackfilled: backfilled === 1,
    },
  }
}

/** Every event in the range but proven robots', newest first, through the
 *  month cache, for a page that does its own counting (the job board's page,
 *  jobs-source.ts).
 *  Throws when the store can't be read. */
export async function readEventsInRange(
  range: DateRange
): Promise<AnalyticsEvent[]> {
  const inside = within(range)
  if (store) {
    const byMonth = await storedMonths(store)
    const wanted = withNextMonth(
      byMonth.map(b => b.month),
      range
    )
      .map(m => byMonth.find(b => b.month === m)!)
      .reverse() // newest first
    const parts = await readMonthsCached(bulkStore ?? store, wanted)
    return splitRobots(
      parts.flat().filter(e => !fromTestCopy(e.ref))
    ).people.filter(e => inside(e.ts))
  }
  return splitRobots(await readDevEvents()).people.filter(e => inside(e.ts))
}

export async function readDashboard(
  range: DateRange,
  page?: string,
  unique = true,
  sourceFilter?: string,
  /** The Org lookup tab's search. A promise, so the catalog it's matched
   *  against (Airtable) loads while the events do; it must never reject. */
  org?: Promise<OrgSpec | null>
): Promise<DashboardData> {
  if (store) {
    try {
      const [{ site, meta }, orgSpec] = await Promise.all([
        loadSiteView(store, range, unique),
        org,
      ])
      return {
        source: 'redis',
        ...meta,
        ...site.fields,
        ...aggregatePage(site, page, sourceFilter, orgSpec ?? null),
      }
    } catch (err) {
      // Degrade gracefully — a Redis blip must not 500 the dashboard.
      console.warn(
        `[analytics] dashboard read failed: ${err instanceof Error ? err.message : String(err)}`
      )
      return { source: 'redis', error: true, ...EMPTY }
    }
  }

  const all = await readDevEvents()
  if (all.length === 0) return { source: 'none', ...EMPTY }
  const devMonthCounts = new Map<string, number>()
  for (const e of all) {
    const month = monthOf(e.ts)
    if (month) devMonthCounts.set(month, (devMonthCounts.get(month) ?? 0) + 1)
  }
  return {
    source: 'local-file',
    oldestTs: all[all.length - 1]?.ts, // newest-first, so the oldest is last
    highTraffic: highTrafficMonth(
      [...devMonthCounts.entries()].map(([month, count]) => ({ month, count }))
    ),
    firstSeenBackfilled: true,
    ...aggregate(
      all,
      range,
      page,
      unique,
      sourceFilter,
      earliestByVid(all),
      (await org) ?? null
    ),
  }
}

// ─── Saved copy of the default view ─────────────────────────────────────────
// A server that hasn't read the store yet needs seconds to download and work
// through the range's events before the dashboard can show anything, and
// that's often: every deploy starts fresh servers (20 to 30 a day when
// Airtable is busy), and idle ones are let go. So while the dashboard is in
// use, the default view (30 days, unique counts) is saved, every tab of it,
// compressed into one key (~100 KB). A server in that state shows the saved
// copy at once while it reads, and the page swaps in the live figures when
// they're ready (page.tsx).
// One copy per environment, so a preview or a local server never replaces
// production's (they can share the database).
const SAVED_VIEW_KEY = `aisafety:analytics:saved-view:${process.env.VERCEL_ENV ?? 'local'}`
// At most this often per server, so a busy session doesn't keep rewriting it.
const SAVE_VIEW_EVERY_MS = 5 * 60_000
// An older copy isn't shown: the live load is better than week-old figures.
const SAVED_VIEW_MAX_AGE_MS = 7 * 86_400_000
const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

/** The fields a dashboard view has, nested, as one string. */
function shapeOf(value: unknown): string {
  if (Array.isArray(value)) return '[]'
  if (value === null || typeof value !== 'object') return typeof value
  return `{${Object.keys(value)
    .sort()
    .map(k => `${k}:${shapeOf((value as Record<string, unknown>)[k])}`)
    .join(',')}}`
}

// A copy is only ever shown by the code that wrote it: the page reads its
// fields without checks, so a copy from before a field was added would break
// the page. The commit stays the same across the Airtable redeploys (they
// rebuild the same code), so those keep the copy; a code change starts
// without one. The shape is a second check, for servers without a commit.
const SAVED_VIEW_BUILD = `${process.env.VERCEL_GIT_COMMIT_SHA ?? 'local'}:${shapeOf(EMPTY)}`

interface SavedView {
  v: 1
  /** The code that wrote it (SAVED_VIEW_BUILD). */
  build: string
  /** Which range it is ('30d'), so a renamed preset never gets the wrong one. */
  rangeKey: string
  unique: boolean
  /** When it was worked out (epoch ms). */
  at: number
  /** Every field but the per-page ones. */
  base: Omit<DashboardData, keyof PageFields>
  /** The per-page fields for each tab's page; '' is no page asked for. */
  pages: Record<string, PageFields>
}

let lastViewSave = 0
let viewSaving = false

/** Save the view for this range (the preset `rangeKey`) and count mode, with
 *  the page panels of every page in `pages`, if the last save from this
 *  server is old enough. Reuses the cached site view, so it costs only the
 *  page panels and the write. Never throws: a failed save only means the next
 *  fresh server waits for the live figures, as before. */
export async function saveViewCopy(
  range: DateRange,
  rangeKey: string,
  unique: boolean,
  pages: string[]
): Promise<void> {
  if (!store || viewSaving || Date.now() - lastViewSave < SAVE_VIEW_EVERY_MS)
    return
  viewSaving = true
  try {
    const { site, meta } = await loadSiteView(store, range, unique)
    const saved: SavedView = {
      v: 1,
      build: SAVED_VIEW_BUILD,
      rangeKey,
      unique,
      at: Date.now(),
      base: { source: 'redis', ...meta, ...site.fields },
      pages: Object.fromEntries([
        ['', aggregatePage(site)],
        ...pages.map(p => [p, aggregatePage(site, p)]),
      ]),
    }
    const packed = await gzipAsync(JSON.stringify(saved))
    await store.set(SAVED_VIEW_KEY, packed.toString('base64'))
    lastViewSave = saved.at
  } catch (err) {
    console.warn(
      `[analytics] saving the dashboard copy failed: ${err instanceof Error ? err.message : String(err)}`
    )
  } finally {
    viewSaving = false
  }
}

/** The saved copy of this view (range preset, count mode, page), but only
 *  while this server would have to read some of the range's months in full
 *  first: once they're in the month cache the live figures come quickly and
 *  win. Null when there's no fitting copy (another range, a source filter, a
 *  page it doesn't hold, too old) or the store can't be read. */
export async function savedViewWhileCold(
  range: DateRange,
  rangeKey: string,
  unique: boolean,
  page?: string,
  sourceFilter?: string
): Promise<{ at: number; data: DashboardData } | null> {
  if (!store || sourceFilter) return null
  try {
    const months = (await store.zrange(MONTHS_KEY, 0, -1)) as string[]
    // The months the live view reads, the tiles' stretch before the range
    // included (readPlan; its lengths aren't known here, so this may count a
    // month the live view would leave out, which only shows the copy).
    const previous = previousWindow(range, Date.now())
    const reads = monthsInRange(months, {
      startMs:
        previous &&
        months.length > 0 &&
        previous.startMs >= monthBounds(months[0]).startMs
          ? previous.startMs
          : range.startMs,
      endMs: range.endMs,
    })
    if (reads.every(m => monthCache.has(m))) return null
    const packed = await store.get<string>(SAVED_VIEW_KEY)
    if (typeof packed !== 'string') return null
    const saved = JSON.parse(
      (await gunzipAsync(Buffer.from(packed, 'base64'))).toString('utf8')
    ) as SavedView
    const pageFields = saved.pages[page ?? '']
    if (
      saved.v !== 1 ||
      saved.build !== SAVED_VIEW_BUILD ||
      saved.rangeKey !== rangeKey ||
      saved.unique !== unique ||
      Date.now() - saved.at > SAVED_VIEW_MAX_AGE_MS ||
      !pageFields
    )
      return null
    return { at: saved.at, data: { ...EMPTY, ...saved.base, ...pageFields } }
  } catch (err) {
    console.warn(
      `[analytics] reading the dashboard copy failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}

// ---------------------------------------------------------------------------
// Last month's visitor figure, for the press page (/media)
// ---------------------------------------------------------------------------

// A finished month never changes, so its figure is worked out once (one full
// read of that month's events, the same aggregation the dashboard runs) and
// then kept under this key for good. Every later page render costs one GET.
const MONTHLY_VISITORS_KEY_PREFIX = 'aisafety:analytics:monthly-visitors:' // + 'YYYY-MM'

export interface MonthlyVisitors {
  /** The month the figures cover, 'YYYY-MM' in the dashboard's timezone. */
  month: string
  /** Distinct visitors among the month's page views: what the dashboard
   *  shows as unique visitors for that month. */
  visitors: number
  /** Browsing sessions (30+ minutes of inactivity starts a new one). */
  visits: number
  /** Raw page views. */
  views: number
}

/** The last complete calendar month before `now`, as its 'YYYY-MM' label and
 *  inclusive epoch-ms bounds. The dashboard's timezone is UTC, so the month
 *  boundaries are UTC too. Exported for the unit test. */
export function lastCompleteMonth(now: number): {
  month: string
  range: DateRange
} {
  const date = new Date(now)
  const startMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)
  const endMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) - 1
  return {
    month: new Date(startMs).toISOString().slice(0, 7),
    range: { startMs, endMs },
  }
}

/** Visitors in the last complete calendar month, or null when there is
 *  nothing to show: no analytics store (contributor mode, CI), no data for
 *  that month, or the store couldn't be read. Callers leave the figure out. */
export async function readLastMonthVisitors(
  now = Date.now()
): Promise<MonthlyVisitors | null> {
  const { month, range } = lastCompleteMonth(now)
  const key = MONTHLY_VISITORS_KEY_PREFIX + month
  try {
    if (store) {
      const kept = await store.get<MonthlyVisitors>(key)
      if (kept && kept.month === month && kept.visitors > 0) return kept
    }
    const data = await readDashboard(range)
    if (data.error || data.visits.uniqueVisitors === 0) return null
    const figures: MonthlyVisitors = {
      month,
      visitors: data.visits.uniqueVisitors,
      visits: data.visits.visitCount,
      views: data.visits.totalViews,
    }
    if (store) await store.set(key, figures)
    return figures
  } catch (err) {
    // Recoverable: the press page simply leaves the traffic row out.
    console.warn(
      `[analytics] last month's visitors unavailable: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}

// The same once-a-month figure per resource page, kept under its own key:
// the Queue puts urgent items on busier pages first (Bryce, 13 Oct 2026).
const MONTHLY_PAGE_VISITORS_KEY_PREFIX =
  'aisafety:analytics:monthly-page-visitors:' // + 'YYYY-MM'

export interface MonthlyPageVisitors {
  /** The month the figures cover, 'YYYY-MM' (UTC). */
  month: string
  /** Distinct visitors among each resource page's views, by path ('/jobs').
   *  Pages with no views that month are left out. */
  pages: Record<string, number>
}

/** Visitors per resource page in the last complete calendar month, or null
 *  when there is nothing to show (no analytics store, no page views that
 *  month, or the store couldn't be read). Worked out once per month, like
 *  readLastMonthVisitors. */
export async function readLastMonthPageVisitors(
  now = Date.now()
): Promise<MonthlyPageVisitors | null> {
  const { month, range } = lastCompleteMonth(now)
  const key = MONTHLY_PAGE_VISITORS_KEY_PREFIX + month
  try {
    if (store) {
      const kept = await store.get<MonthlyPageVisitors>(key)
      if (kept && kept.month === month && Object.keys(kept.pages ?? {}).length)
        return kept
    }
    const data = await readDashboard(range)
    if (data.error) return null
    const pathOf = new Map(
      Object.entries(PAGE_NAME_BY_PATH).map(([path, name]) => [name, path])
    )
    const pages: Record<string, number> = {}
    for (const { name, count } of data.visits.byPage) {
      const path = pathOf.get(name)
      if (path && count > 0) pages[path] = count
    }
    if (!Object.keys(pages).length) return null
    const figures: MonthlyPageVisitors = { month, pages }
    if (store) await store.set(key, figures)
    return figures
  } catch (err) {
    // Recoverable: the Queue keeps its date-only order.
    console.warn(
      `[analytics] last month's page visitors unavailable: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}

export interface FirstSeenBackfillResult {
  /** Distinct visitors found across every stored month. */
  visitors: number
  /** How many of them got a first-seen timestamp written — new to the hash,
   *  or earlier than what the live write path had recorded. */
  written: number
  months: string[]
}

/** One-off fill of the first-seen hash from every stored month, so visitors
 *  from before the hash existed are recognised as returning instead of
 *  looking new on their next visit. Reads the whole store (the same cost as
 *  an "All time" dashboard load), then writes each visitor's earliest
 *  timestamp wherever the hash has none or a later one — the live HSETNX path
 *  can only have seen events since the feature deployed. Idempotent: a second
 *  run finds nothing earlier and writes nothing. Sets the backfilled marker
 *  when done, which switches off the dashboard's "history incomplete" note.
 *  Safe alongside live traffic: a visitor's first event landing mid-run is
 *  either in the scan (and wins by being earliest) or newer than anything the
 *  scan has for them. */
export async function backfillFirstSeen(): Promise<FirstSeenBackfillResult> {
  if (!store) {
    throw new Error(
      'backfillFirstSeen needs the Redis backend; the dev file store derives first-seen from the whole file'
    )
  }
  const byMonth = await storedMonths(store)
  const all = await readMonths(bulkStore ?? store, [...byMonth].reverse())
  const earliest = earliestByVid(all)
  const vids = [...earliest.keys()]
  let written = 0
  for (let i = 0; i < vids.length; i += FIRST_SEEN_CHUNK) {
    const chunk = vids.slice(i, i + FIRST_SEEN_CHUNK)
    const existing = await readFirstSeen(store, chunk)
    const updates: Record<string, number> = {}
    for (const vid of chunk) {
      const t = earliest.get(vid)!
      const cur = existing.get(vid)
      if (cur == null || t < cur) updates[vid] = t
    }
    const n = Object.keys(updates).length
    if (n > 0) {
      await store.hset(FIRST_SEEN_KEY, updates)
      written += n
    }
  }
  await store.set(FIRST_SEEN_BACKFILLED_KEY, {
    doneAt: new Date().toISOString(),
    visitors: vids.length,
    written,
  })
  return { visitors: vids.length, written, months: byMonth.map(b => b.month) }
}

export interface MigrationResult {
  /** True when a previous run already did the copy, so this call was a no-op. */
  alreadyMigrated: boolean
  /** Events copied out of the legacy list, per month. Empty on a no-op. */
  copied: Record<string, number>
}

/** One-time copy of the retired single-list store into the per-month lists.
 *  COPIES rather than moves: the legacy list stays untouched so a rolled-back
 *  deployment (which only knows the old key) still sees its data, while new
 *  code never reads it — each event lives in exactly one place per code
 *  version, so nothing double-counts.
 *
 *  A marker key claimed with SET NX makes a second call a no-op — two copies
 *  would double every pre-migration event. The marker is claimed BEFORE the
 *  copy and then updated with per-month progress after every copied batch, so
 *  a mid-copy crash leaves an exact record of what landed. Recovery from such
 *  a crash (never needed if the one POST succeeds): read the marker's copied
 *  counts, then for each listed month LTRIM that many elements OFF THE TAIL of
 *  its month list (copied legacy events always sit at the tail, and head
 *  growth from live traffic doesn't disturb a trim expressed as "keep the
 *  first llen − copied"), delete the marker, and POST again. Do NOT delete
 *  whole month lists: they also hold every event recorded since the deploy,
 *  which exists nowhere else.
 *
 *  Run it a minute or so AFTER the deploy settles: an old-code instance
 *  draining its last requests can still append to the legacy list, and an
 *  event landing there after this function has read the list would be missed
 *  (visible in old dashboards, absent from new ones — recover as above, then
 *  re-run). */
export async function migrateLegacyEvents(): Promise<MigrationResult> {
  if (!store) {
    throw new Error(
      'migrateLegacyEvents needs the Redis backend; the dev file store has no legacy list'
    )
  }
  const claimed = await store.set(
    MIGRATED_KEY,
    { startedAt: new Date().toISOString(), copied: {} },
    { nx: true }
  )
  if (claimed !== 'OK') return { alreadyMigrated: true, copied: {} }

  // The legacy list is bounded (it was capped at 5,000), but read it in chunks
  // anyway — same response-size caution as readMonths.
  const len = await store.llen(LEGACY_EVENTS_KEY)
  const events: AnalyticsEvent[] = []
  for (let start = 0; start < len; start += READ_CHUNK) {
    events.push(
      ...(await store.lrange<AnalyticsEvent>(
        LEGACY_EVENTS_KEY,
        start,
        start + READ_CHUNK - 1
      ))
    )
  }

  // Group by month, keeping each group newest-first (the list already is).
  const byMonth = new Map<string, AnalyticsEvent[]>()
  for (const e of events) {
    const month = monthOf(e.ts)
    if (!month) {
      console.warn(`[analytics] migration skipping event with bad ts: ${e.ts}`)
      continue
    }
    const group = byMonth.get(month) ?? []
    group.push(e)
    byMonth.set(month, group)
  }

  // Legacy events are all older than anything the new code has written (up to
  // a few seconds of rolling-deploy overlap, which only bends ordering at the
  // seam, never counts), so they belong at the TAIL of their month lists:
  // rpush in newest-first order keeps each list newest-first overall. Batches
  // are sent as separate sequential requests (not one pipeline, which would
  // still be a single oversized REST call) so no request can outgrow Upstash's
  // request-size limit, and the marker is updated after every batch so a crash
  // leaves an exact recovery record (see the docstring).
  const copied: Record<string, number> = {}
  const startedAt = new Date().toISOString()
  for (const [month, group] of byMonth) {
    for (let start = 0; start < group.length; start += 500) {
      await store.rpush(
        MONTH_KEY_PREFIX + month,
        ...group.slice(start, start + 500)
      )
      copied[month] = Math.min(start + 500, group.length)
      await store.set(MIGRATED_KEY, { startedAt, copied })
    }
    await store.zadd(MONTHS_KEY, {
      score: monthScore(month),
      member: month,
    })
  }
  await store.set(MIGRATED_KEY, {
    doneAt: new Date().toISOString(),
    copied,
  })
  return { alreadyMigrated: false, copied }
}
