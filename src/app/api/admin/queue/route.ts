/*
  Queue API. GET needs the queue area (canViewQueue); POST needs a grant
  that writes there (canWorkQueue): 'edit', 'suggest' ("can edit, Bryce
  checks first", queue-suggest.ts), or 'choose' ("can edit, Bryce checks
  when asked").

  GET  /api/admin/queue                        → { items, agent, chat,
                                                   teamChat? }
       (the rows only, no logo lookup, so the list lands in about a second;
       the page then asks /api/admin/queue/logos for the pictures)
  GET  /api/admin/queue?sync=1                 → the same, after closing the
       open Add rows whose record was deleted, published or hidden in
       Airtable itself – what the Mac worker does every five minutes, done
       now for the page's refreshes. A write, so it takes the edit grant;
       a viewer gets the plain list.
  GET  /api/admin/queue?decided=1              → { items } – every decided row,
       newest decision first, for the search's "Earlier" group (read only
       while a search is typed)
  GET  /api/admin/queue?team=1                 → { items, edits, targets } –
       the owner only: the rows someone else decided, fixed or deleted in the last 30
       days, and their edits to listings with no row, for his "Rob: 5 new"
       (queue-team-done.ts)
  GET  /api/admin/queue?id=<rec>               → { item } – one row as it is now
       (the page follows a Reopen with it until the Mac is done)
  GET  /api/admin/queue?ids=<rec>,<rec>,…      → { items } – up to 50 rows as
       they are now, in one read: the past decisions with a Fable chat, for
       the list's "Fable chats" section (missing rows are left out)
  GET  /api/admin/queue?target=<tbl>/<rec>     → { fields, attachments, schema,
       shown } (live; `shown` is the record's fingerprint, which the page
       sends back when it publishes an addition – queue-shown.ts; &fresh=1
       reads the table's field list anew, asked after a refusal)
  GET  /api/admin/queue?listing=<rec>          → { listing } – the listing with
       that record id as it is in Airtable now, whichever resource table
       holds it and whether or not the Queue ever did (null when none has
       it): what the search shows for a pasted id – queue-listing.ts
  GET  /api/admin/queue?find=<words>           → { listings, more } – every
       listing in a resource table whose text holds the words, published,
       hidden or never published, for the search's Listings group
       (queue-listing-search.ts)
  GET  /api/admin/queue?history=<rec>          → { items, edits } – every Queue
       row about the listing with that record id, for its history on the
       page: who published it and who changed what since – queue-history.ts;
       `edits` are the ones made where the search found it, with no row to
       keep them (listing-edits.ts)
  GET  /api/admin/queue?order=<tbl>            → { order } – the page's published
       listings by Sort, for placing an addition (null for a table with no Sort)
  GET  /api/admin/queue?pins=1                 → { pins } – the communities
       with a pin on /communities, for the map under a community (live) –
       src/lib/admin/communities-map.ts
  GET  /api/admin/queue?place=<Location>       → { at } – where that is
       ({ lat, lng }), to put a community's pin there; null when not found
  GET  /api/admin/queue?map=1                  → { records } – every Field map
       listing with its place, unpublished ones included (live, the map
       editor's own read; published logos are the site's copies), for the
       map strip on a /map addition – queue-map.ts
  POST /api/admin/queue  body { id, action, edits?, reason?, replyDraft? } → { item }
       action: accept | reject | edit | later | undo | flag | reopen | fix
       | delete | wait | public | position-seen
       (later sets the item aside for { weeks } weeks, 1 to 52 and one when
       none is sent, and Fable reviews it again then – queue-later.ts;
       wait, body { on }, puts it in Waiting on them for a question he asked
       them outside email, or with on: false takes it out – waitItem;
       position-seen marks an addition's Position list as opened, so the
       box stops standing out – seePosition;
       delete discards an open item silently: an addition's unpublished
       record goes too, the row closes, no reply, no Undo – deleteItem;
       undo also brings back an item set aside; edit keeps the page's pending edits, and the reply draft as
       edited, on the row – nothing more; flag writes the verdict, reasons
       and reject buttons Fable gave in the chat onto the row, body
       { flag } – or { undo: true } to put back what it replaced –
       queue-flag.ts; reopen brings a declined addition back, however
       old: the Mac rebuilds a deleted record from the row's saved copy –
       queue-reopen.ts; fix writes edits straight onto the listing of an
       addition already published or a change already applied, from Done
       today). An undo that could not put a field back (a picture with no
       copy to write, queue-before-picture.ts) adds { notPutBack: [names] }.
       Accepting a rule that brings wording for the public listing policy
       also takes { public: 'apply' | 'internal', publicSeen: <the wording
       the page showed> } – queue-rule-instant.ts; without them, or with
       wording that has changed since, the accept is refused. public, body
       { text, seen }, puts his own words for that sentence on the rule in
       place of the ones the page showed (seen) – savePublicWording,
       queue-rule-public.ts; nothing reaches the public page until Apply.
       wording, body { index, text, seen }, puts his own words in place of
       what the rule's edit `index` puts in its file, as the card's box
       started from them (seen) – saveRuleWording, queue-rule-edits.ts;
       nothing reaches a rulebook until Apply.

  Bryce checks first (queue-suggest.ts). With the 'suggest' grant, accept,
  reject, delete and later are refused (403); the page sends them as
       suggest  body { did: accept | reject | delete | later, weeks?,
                edits?, replyDraft?, keep?, public?, publicSeen?, reason?,
                rejectReply? } – runs the decision's own checks, keeps the
                edits and reply draft on the row, and saves the suggestion
                on For Bryce; nothing is decided
       withdraw takes back their own suggestion or question (with full
                edit: dismisses anyone's, e.g. on a row a bot closed)
       ask      body { question } – on any item, decided ones included
  and every other action works as with 'edit', except that edit is refused
  while a suggestion on the item waits (theirs or anyone's). With full edit, accept
  and delete on an item carrying a suggestion also take
  { suggested: <its at, as the page showed it> } and are refused with 412
  when the page had not shown it yet (requireSuggestionSeen): the page
  reads the item again. The decision puts a `decided` record
  for the suggester (or asker) on For Bryce in place of what waited: what
  was decided, what the decider changed from theirs, and { note } when the
  decision sent one, a word for them; it waits at the top of their list
  until their withdraw (Got it) clears it. Its History line names the
  suggester too, and keeps the note. answer, body { answer }, answers a
  question (full edit only). note, body { note, to }, hands an open item
  nobody has suggested on to `to`, one of the people whose decisions are
  checked first, with the note ("Note for Rob", full edit only): it heads
  their list until they suggest or ask (noteForItem). With { keep: true }
  and no `to` the note stays on the item, which goes to nobody (Keep here,
  keepNote). note, ask and answer also take { pictures: [{ data }] }, the
  screenshots pasted with them as base64 (queue-note-pictures.ts): four at
  most, 1 MB each, 3 MB together, stored once the action's checks pass.

  `agent` is { port, token } for the local agent on the owner's Mac (null
  when QUEUE_AGENT_SECRET is not set): the page calls it after an accept so
  a Gmail reply draft lands at once instead of on the worker's next pass.
  Only an owner gets it (QUEUE_CHAT_OWNERS, a comma list of emails, else
  the root admins): nobody else's browser can reach his Mac, so for them
  it would only ping their own computer.

  `chat` says which Fable chat the page mounts (queue-team-chat.ts,
  chatKind): 'mac' for an owner (the chat on his Mac, as before), 'team'
  for everyone else who can work the Queue when QUEUE_TEAM_AGENT_SECRET is
  set (the same chat program on a server, reached through
  /api/admin/queue/chat), null otherwise. With 'team' comes
  `teamChat: { online }`: whether that server's agent has asked the site
  for work in the last minute. An owner gets it too while the team chat is
  set up, for the teammates' chats his panel shows (queue-chat-shared.ts).

  The owner's Discord items are his alone (queue-owner-only.ts, 4 December
  2026): for anyone else every read above leaves them out (the list,
  decided, ids, history), and id or any POST on one answers 404, as for a
  row that no longer exists.

  With the 'choose' grant (30 Dec 2026) both ways are open on a change:
  accept, reject, delete and later decide, as with 'edit', and suggest hands
  that one item's decision to Bryce first. On an addition they are refused
  (403) as with 'suggest' (alwaysChecked, queue-check.ts). One more thing it
  does not decide: an item with a suggestion waiting on it (409: it waits
  for Bryce until it is taken back). In everything else it is a teammate, as 'suggest' is: no answer,
  sendBack or note, and only its own withdraw.

  A rule is view-only on both of those grants (ruleRefuses,
  queue-check.ts): every action on one is refused (403) but ask, the note
  they can leave Bryce, and withdraw.

  Every action that decides, edits or undoes something (all but edit, flag
  and public) is written onto the row's History with the signed-in admin's
  name, in the same write – queue-history.ts.

  What is applied is what the person saw (queue-shown.ts). Every Change and
  Rule item carries `shown`, a fingerprint of its proposed changes or its
  edits as the row held them when it was read. accept, delete and a
  suggestion of either on such an item take { shown: <the item's, as the
  page showed it> } and are refused with 412 when the row's fingerprint is
  no longer that one (or none was sent): the page reads the item again.
  reject and later put nothing live and go through either way. The
  fingerprint that passed is kept on the decision's History entry, where
  the Mac checks it before it writes an applied rule. Every History entry
  also carries the signed-in admin's address (`email`), which the page is
  never sent.

  A flag written from a reply in someone's Fable chat leaves a History
  line with their name ("Fable changed the verdict in Rob's chat") unless
  the chat is an owner's own, which leaves none, as before; so does
  putting the earlier one back.

  A POST must come from the admin's own page (own-page.ts): JSON, and
  neither from another site nor from another host under the same domain.

  Every accept writes to the live base, so the route re-reads the row first
  and refuses anything already decided (409). No fresh-session requirement:
  an accept is no more dangerous than a map-editor save, and the point of
  the page is one click.
*/

import { NextRequest } from 'next/server'
import { isTeammateMode } from '@/lib/admin/access'
import {
  canViewQueue,
  canWorkQueue,
  currentAdmin,
  queueMode,
} from '@/lib/admin/auth'
import { queueTeammates } from '@/lib/admin/users'
import {
  CHECKER_NAME,
  openSuggestion,
  SUGGEST_DIDS,
  type SuggestDid,
} from '@/lib/admin/queue-suggest'
import { MAX_WEEKS, weeksOf } from '@/lib/admin/queue-later'
import { listingEdits, teamEdits } from '@/lib/admin/listing-edits'
import { mapForStrip } from '@/lib/admin/queue-map'
import { pinsForQueue } from '@/lib/admin/communities-map'
import { geocodeCity } from '@/lib/assistant/geocode'
import {
  acceptItem,
  agentInfo,
  answerItem,
  askItem,
  closeHandledRows,
  deleteItem,
  findListing,
  searchListings,
  fixItem,
  flagItem,
  getPageOrder,
  getQueueItem,
  getQueueItems,
  laterItem,
  listDecided,
  listTeamDone,
  queueTargets,
  listForListing,
  listQueue,
  QueueError,
  rejectItem,
  reopenItem,
  readTarget,
  requireRecordShown,
  requireShown,
  requireSuggestionSeen,
  sanitiseEdits,
  saveEdits,
  savePublicWording,
  saveRuleWording,
  seePosition,
  keepNote,
  noteForItem,
  sendBackItem,
  suggestItem,
  undoItem,
  unflagItem,
  waitItem,
  withdrawItem,
  type NotePictures,
} from '@/lib/admin/queue'
import { notOwnPageRequest } from '@/lib/admin/own-page'
import { sentNotePictures } from '@/lib/admin/queue-note-pictures'
import { storeNotePictures } from '@/lib/admin/queue-note-store'
import { actingAs } from '@/lib/admin/queue-actor'
import { parseFlag } from '@/lib/admin/queue-flag'
import {
  alwaysChecked,
  checkedRefusal,
  HIDE_REFUSAL,
  RULE_REFUSAL,
  ruleRefuses,
} from '@/lib/admin/queue-check'
import { HIDE_FIELD } from '@/lib/admin/queue-fields'
import { publicChoiceOf } from '@/lib/admin/queue-rule-instant'
import { RULE_TESTING_REFUSAL } from '@/lib/admin/queue-rule-tested'
import { withOwnRules } from '@/lib/admin/queue-rule-edits'
import {
  HELD_RULE_REFUSAL,
  seesRule,
  withoutHeldRules,
} from '@/lib/admin/queue-rule-held'
import {
  isQueueOwner,
  ownerOnly,
  queueOwners,
  seenBy,
} from '@/lib/admin/queue-owner-only'
import { chatKind } from '@/lib/admin/queue-team-chat'
import { workMailbox } from '@/lib/admin/queue-source'
import {
  relayErrorText,
  teamAgentSecret,
  teamRelay,
} from '@/lib/admin/queue-team-relay'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

async function ensureAuth(write: boolean): Promise<Response | null> {
  const allowed = write ? await canWorkQueue() : await canViewQueue()
  if (!allowed) return json({ error: 'unauthorized' }, 401)
  return null
}

/** A QueueError carries text written for the page; anything else is
 *  logged and answered with a plain summary, never the raw error. */
function failure(e: unknown): Response {
  if (e instanceof QueueError) {
    return json({ error: e.detail }, e.status)
  }
  const msg = e instanceof Error ? e.message : String(e)
  console.error('[admin-queue]', msg)
  return json(
    { error: 'The queue could not do that; details are in the server log.' },
    502
  )
}

/** Whether the team chat's server has asked for work lately. A relay that
 *  cannot be read counts as offline: the list must still load. */
async function teamOnline(): Promise<boolean> {
  try {
    return await teamRelay().online()
  } catch (e) {
    console.warn(
      '[admin-queue] could not read whether the team chat is online:',
      relayErrorText(e)
    )
    return false
  }
}

export async function GET(req: NextRequest) {
  const auth = await ensureAuth(false)
  if (auth) return auth
  try {
    const me = await currentAdmin()
    // Discord items are the owner's alone (queue-owner-only.ts): every read
    // of Queue rows below leaves them out for anyone else.
    const owner = isQueueOwner(me?.email)
    if (req.nextUrl.searchParams.get('decided') === '1') {
      return json({ items: seenBy(await listDecided(), owner) })
    }
    // What the others did without a check, for the owner to look through
    // afterwards (queue-team-done.ts).
    if (req.nextUrl.searchParams.get('team') === '1') {
      if (!owner) return json({ error: 'unauthorized' }, 401)
      const [rows, edits] = await Promise.all([
        listTeamDone(queueOwners()),
        teamEdits().catch(e => {
          console.warn('[admin-queue] edits by the team not read:', e)
          return []
        }),
      ])
      return json({
        items: withOwnRules(withoutHeldRules(rows, me?.email), me?.email),
        edits,
        // With the pictures: this list is read behind the page, so it can
        // wait for them.
        targets: await queueTargets([
          ...rows.map(r => ({
            table: r.targetTable ?? '',
            record: r.targetRecord ?? '',
          })),
          ...edits,
        ]),
      })
    }
    const several = req.nextUrl.searchParams.get('ids')
    if (several !== null) {
      return json({
        items: withOwnRules(
          withoutHeldRules(
            seenBy(await getQueueItems(several.split(',')), owner),
            me?.email
          ),
          me?.email
        ),
      })
    }
    const one = req.nextUrl.searchParams.get('id')
    if (one) {
      const item = await getQueueItem(one)
      if (!item || (!owner && ownerOnly(item)) || !seesRule(item, me?.email)) {
        return json({ error: 'That item no longer exists.' }, 404)
      }
      return json({ item: withOwnRules([item], me?.email)[0] })
    }
    // The Field map as it stands, for the map strip on a /map addition:
    // every listing with its place, the ones not yet published included.
    if (req.nextUrl.searchParams.get('map') === '1') {
      return json({ records: await mapForStrip() })
    }
    // The communities with a pin on the site's map, for the map under a
    // community; and where a Location is, to put a pin there.
    if (req.nextUrl.searchParams.get('pins') === '1') {
      return json({ pins: await pinsForQueue() })
    }
    const place = req.nextUrl.searchParams.get('place')
    if (place !== null) {
      return json({ at: await geocodeCity(place.slice(0, 200)) })
    }
    const listing = req.nextUrl.searchParams.get('listing')
    if (listing) return json({ listing: await findListing(listing) })
    // Every listing in Airtable holding the search's words, in any state.
    const find = req.nextUrl.searchParams.get('find')
    if (find !== null) return json(await searchListings(find))
    const history = req.nextUrl.searchParams.get('history')
    if (history) {
      const [rows, edits] = await Promise.all([
        listForListing(history),
        // The rest of the history still shows without them.
        listingEdits(history).catch(e => {
          console.warn('[admin-queue] listing edits not read:', e)
          return []
        }),
      ])
      return json({ items: seenBy(rows, owner), edits })
    }
    const orderOf = req.nextUrl.searchParams.get('order')
    if (orderOf) return json({ order: await getPageOrder(orderOf) })
    const target = req.nextUrl.searchParams.get('target')
    if (target) {
      const [table = '', record = ''] = target.split('/')
      const read = await readTarget(
        table,
        record,
        req.nextUrl.searchParams.get('fresh') === '1'
      )
      if (!read) return json({ error: 'That record no longer exists.' }, 404)
      return json({
        fields: read.fields,
        attachments: read.attachments,
        schema: read.schema,
        // What this read shows of the record, for a Publish to be made on.
        shown: read.shown,
      })
    }
    let items = await listQueue()
    if (
      req.nextUrl.searchParams.get('sync') === '1' &&
      (await canWorkQueue())
    ) {
      // Every row, the owner's Discord items included: closing the handled
      // ones is the same whoever's page asks.
      const closed = new Set(await closeHandledRows(items))
      if (closed.size) items = items.filter(i => !closed.has(i.id))
    }
    // A rule this person's own Fable chat drafted says so on its mark
    // (queue-rule-edits.ts, ownChatRule). One that waits
    // for the decision on its item is theirs alone to see until then
    // (queue-rule-held.ts).
    items = withOwnRules(
      withoutHeldRules(seenBy(items, owner), me?.email),
      me?.email
    )
    // Which Fable chat this person's page mounts. Only an owner's page is
    // handed the Mac agent: anyone else's would call their own computer.
    const email = me?.email ?? ''
    const chat = chatKind({
      email,
      owners: queueOwners(),
      canWork: await canWorkQueue(),
      teamOn: Boolean(teamAgentSecret()),
    })
    return json({
      items,
      agent: chat === 'mac' ? agentInfo(email, me?.name ?? null) : null,
      chat,
      // A teammate's own @aisafety.com mailbox, which gets every form's
      // email: Q opens their copy there (queue-source.ts).
      mailbox: chat === 'mac' ? null : workMailbox(email),
      // An owner is told too: his panel then shows the teammates' chats on
      // the item, read through the same relay (queue-chat-shared.ts).
      ...(chat === 'team' || (chat === 'mac' && teamAgentSecret())
        ? { teamChat: { online: await teamOnline() } }
        : {}),
    })
  } catch (e) {
    return failure(e)
  }
}

const ACTIONS = new Set([
  'accept',
  'reject',
  'edit',
  'later',
  'undo',
  'flag',
  'reopen',
  'fix',
  'delete',
  'wait',
  'position-seen',
  'public',
  'wording',
  'suggest',
  'withdraw',
  'ask',
  'answer',
  'sendBack',
  'note',
])

/** The actions that decide an item. With the 'suggest' grant they arrive as
 *  'suggest' instead; sent as themselves (an old tab), they are refused.
 *  The 'choose' grant sends either on a change, and only 'suggest' on an
 *  addition (alwaysChecked, queue-check.ts). */
const DECISIONS = new Set(['accept', 'reject', 'delete', 'later'])

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : []

/** The edits the page sends with a decision, or keeps as a draft. A change
 *  may hide its listing too, since Hide? is among its other fields there;
 *  an addition not yet published has no such box. */
const pageEdits = (item: { type: string }, edits: unknown) =>
  sanitiseEdits(edits, { hide: item.type === 'Change' })

export async function POST(req: NextRequest) {
  // The session rides on a cookie, which a browser also sends with a form
  // on another site: only the Queue page's own JSON writes are taken.
  if (notOwnPageRequest(req, { json: true })) {
    return json(
      { error: 'That request did not come from the Queue page.' },
      403
    )
  }
  const auth = await ensureAuth(true)
  if (auth) return auth
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await req.json()
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>
    }
  } catch {
    // empty body: handled below
  }
  const id = typeof body.id === 'string' ? body.id : ''
  const action = typeof body.action === 'string' ? body.action : ''
  if (!ACTIONS.has(action)) return json({ error: 'unknown action' }, 400)
  const me = await currentAdmin()
  // Every History entry written below carries this person's address beside
  // their name (queue-actor.ts): the Mac goes by the address.
  return actingAs(me?.email, () => decide(id, action, body, me))
}

/** The row as it is after an action, marked for the person who acted. */
async function readBack(
  id: string,
  me: Awaited<ReturnType<typeof currentAdmin>>
) {
  const item = await getQueueItem(id)
  return item ? withOwnRules([item], me?.email)[0] : item
}

/** One action on one item, by the signed-in admin. */
async function decide(
  id: string,
  action: string,
  body: Record<string, unknown>,
  me: Awaited<ReturnType<typeof currentAdmin>>
): Promise<Response> {
  try {
    const item = await getQueueItem(id)
    // Another person's page never lists the owner's Discord items, so to
    // them it is not there (queue-owner-only.ts).
    if (
      !item ||
      (!isQueueOwner(me?.email) && ownerOnly(item)) ||
      !seesRule(item, me?.email)
    ) {
      return json({ error: 'That item no longer exists.' }, 404)
    }
    const mode = await queueMode()
    // A rule is view-only to a teammate, but for a note (queue-check.ts).
    if (ruleRefuses(item, mode, action)) {
      return json({ error: RULE_REFUSAL }, 403)
    }
    // A rule waiting for the decision on its item is applied by nobody
    // until the Mac has checked it against that decision and let it out
    // (queue-rule-held.ts).
    if (item.ruleHeld && action === 'accept') {
      return json({ error: HELD_RULE_REFUSAL }, 409)
    }
    // Nor one whose test is still running, or went against Bryce and is
    // being rewritten (queue-rule-tested.ts). His own page has such a rule
    // only while his chat is rewording it, and then Apply is his call.
    if (item.ruleTesting && !isQueueOwner(me?.email) && action === 'accept') {
      return json({ error: RULE_TESTING_REFUSAL }, 409)
    }
    // The name the row's history keeps for this action.
    const by = me?.name || me?.email || null
    const teammate = isTeammateMode(mode)
    if (
      (alwaysChecked(item, mode) && DECISIONS.has(action)) ||
      (teammate &&
        (action === 'answer' || action === 'sendBack' || action === 'note'))
    ) {
      return json(
        {
          error:
            action === 'answer'
              ? `Answers come from ${CHECKER_NAME} or someone else with full Queue edit.`
              : action === 'sendBack'
                ? `Only ${CHECKER_NAME} or someone else with full Queue edit sends a suggestion back.`
                : action === 'note'
                  ? `Notes for the team come from ${CHECKER_NAME} or someone else with full Queue edit. Ask ${CHECKER_NAME} instead.`
                  : checkedRefusal(mode),
        },
        403
      )
    }
    // They asked for a check on this one, so it isn't decided past Bryce
    // while it waits: they take it back first.
    if (
      mode === 'choose' &&
      DECISIONS.has(action) &&
      openSuggestion(item.forBryce)
    ) {
      return json(
        {
          error: `This one is waiting for ${CHECKER_NAME} to check, so nothing was decided. Take it back first to decide it yourself.`,
        },
        409
      )
    }
    if (!teammate && action === 'suggest') {
      return json(
        { error: 'You can decide this yourself, with no suggestion.' },
        400
      )
    }
    // What the page showed matters to what goes live (accept) and to what
    // can't be undone (delete). A Reject or a Review again puts nothing on
    // the site and has its Undo, so it goes through whatever was updated a
    // moment before (Bryce, 22 Dec 2026).
    const does = action === 'suggest' ? body.did : action
    if (does === 'accept' || does === 'delete') {
      if (action !== 'suggest') {
        requireSuggestionSeen(
          item,
          typeof body.suggested === 'string' ? body.suggested : null
        )
      }
      // A change or a rule: on the changes or edits it showed
      // (queue-shown.ts).
      requireShown(item, body.shown)
    } else if (item.shown && body.shown !== item.shown) {
      // Not what they saw, so not kept on the History line as if it were.
      item.shown = null
    }
    // Review again: in how many weeks. A tab from before there was a choice
    // sends none, which is the week it offered.
    const weeks = body.weeks === undefined ? 1 : weeksOf(body.weeks)
    if (does === 'later' && weeks === null) {
      return json({ error: `Pick 1 to ${MAX_WEEKS} weeks.` }, 400)
    }
    // Publishing an addition, or suggesting it, is made on the record the
    // page showed: what goes on the site is the record as it stands.
    if (does === 'accept') await requireRecordShown(item, body.shown)
    // With full edit, a decision on a teammate's suggestion or question may
    // carry a word for them (queue-suggest.ts, Decided).
    const note = typeof body.note === 'string' ? body.note : null
    // Screenshots pasted into a note, a question or an answer
    // (queue-note-pictures.ts): checked here, stored by the action once its
    // own checks have passed, just before its write.
    let pictures: NotePictures = []
    if (action === 'note' || action === 'ask' || action === 'answer') {
      const sent = sentNotePictures(body.pictures)
      if (!sent.ok) return json({ error: sent.error }, 400)
      if (sent.pictures.length) {
        pictures = () => storeNotePictures(sent.pictures)
      }
    }
    let notPutBack: string[] = []
    if (action === 'suggest') {
      const did = body.did as SuggestDid
      if (!SUGGEST_DIDS.includes(did)) {
        return json({ error: 'Suggest what?' }, 400)
      }
      const choice = publicChoiceOf(body.public)
      await suggestItem(
        item,
        {
          did,
          weeks: weeks ?? 1,
          edits: body.edits === undefined ? null : pageEdits(item, body.edits),
          replyDraft:
            typeof body.replyDraft === 'string' ? body.replyDraft : null,
          keep: strings(body.keep),
          publicWording: choice
            ? {
                choice,
                seen:
                  typeof body.publicSeen === 'string' ? body.publicSeen : null,
              }
            : null,
          reason: typeof body.reason === 'string' ? body.reason : '',
          note,
          spotFilled:
            typeof body.spotFilled === 'boolean' ? body.spotFilled : undefined,
          rejectReply:
            typeof body.rejectReply === 'string' ? body.rejectReply : null,
        },
        by
      )
    } else if (action === 'withdraw') {
      await withdrawItem(item, by, !teammate)
    } else if (action === 'ask') {
      await askItem(
        item,
        typeof body.question === 'string' ? body.question : '',
        by,
        pictures
      )
    } else if (action === 'answer') {
      await answerItem(
        item,
        typeof body.answer === 'string' ? body.answer : '',
        by,
        pictures
      )
    } else if (action === 'sendBack') {
      await sendBackItem(
        item,
        typeof body.note === 'string' ? body.note : '',
        typeof body.suggested === 'string' ? body.suggested : null,
        by
      )
    } else if (action === 'note' && body.keep === true) {
      // Keep here: the note stays on the item, which goes to nobody.
      await keepNote(
        item,
        typeof body.note === 'string' ? body.note : '',
        by,
        pictures
      )
    } else if (action === 'note') {
      await noteForItem(
        item,
        typeof body.note === 'string' ? body.note : '',
        typeof body.to === 'string' ? body.to : '',
        await queueTeammates(),
        by,
        pictures
      )
    } else if (action === 'accept') {
      const choice = publicChoiceOf(body.public)
      await acceptItem(
        item,
        pageEdits(item, body.edits),
        typeof body.replyDraft === 'string' ? body.replyDraft : null,
        // Proposed fields Fable has already changed on the record.
        Array.isArray(body.keep)
          ? body.keep.filter((k): k is string => typeof k === 'string')
          : [],
        // A rule's wording for the public listing policy: what he chose,
        // and the wording the page showed him.
        choice
          ? {
              choice,
              seen:
                typeof body.publicSeen === 'string' ? body.publicSeen : null,
            }
          : null,
        by,
        note
      )
    } else if (action === 'reject') {
      await rejectItem(
        item,
        typeof body.reason === 'string' ? body.reason : '',
        typeof body.rejectReply === 'string' ? body.rejectReply : null,
        by,
        note
      )
    } else if (action === 'edit') {
      await saveEdits(
        item,
        pageEdits(item, body.edits),
        typeof body.replyDraft === 'string' ? body.replyDraft : undefined,
        Array.isArray(body.keys)
          ? body.keys.filter((k): k is string => typeof k === 'string')
          : undefined,
        { by, checkFirst: teammate }
      )
      return json({ item: await readBack(id, me) })
    } else if (action === 'fix') {
      const edits = sanitiseEdits(body.edits, { hide: true })
      // Taking a listing off the site is a decision, not a fix.
      if (HIDE_FIELD in edits && mode === 'suggest') {
        return json({ error: HIDE_REFUSAL }, 403)
      }
      await fixItem(item, edits, by)
    } else if (action === 'later') {
      await laterItem(item, by, note, weeks ?? 1)
    } else if (action === 'wait') {
      await waitItem(item, body.on !== false, by)
    } else if (action === 'position-seen') {
      await seePosition(item, by)
    } else if (action === 'public') {
      if (typeof body.text !== 'string') {
        return json({ error: 'No wording was sent.' }, 400)
      }
      await savePublicWording(
        item,
        body.text,
        typeof body.seen === 'string' ? body.seen : null
      )
    } else if (action === 'wording') {
      if (typeof body.text !== 'string' || typeof body.index !== 'number') {
        return json({ error: 'No wording was sent.' }, 400)
      }
      await saveRuleWording(
        item,
        body.index,
        body.text,
        typeof body.seen === 'string' ? body.seen : null,
        { by, checkFirst: teammate }
      )
    } else if (action === 'delete') {
      await deleteItem(item, by, note)
    } else if (action === 'reopen') {
      await reopenItem(item, by)
    } else if (action === 'flag') {
      // From a teammate's chat it is on the item's History with their
      // name; from an owner's own chat it leaves no line, as before.
      const named = isQueueOwner(me?.email) ? undefined : by
      if (body.undo === true) {
        await unflagItem(item, named)
      } else {
        const parsed = parseFlag(body.flag, item.type)
        if ('error' in parsed) return json({ error: parsed.error }, 400)
        await flagItem(item, parsed.flag, named)
      }
    } else {
      notPutBack = await undoItem(item, by)
    }
    console.log(
      `[admin-queue] ${action} ${item.type} ${item.id} "${item.title}" by ${me?.name ?? me?.email ?? '?'}${notPutBack.length ? ` – not put back: ${notPutBack.join(', ')}` : ''}`
    )
    return json({
      item: await readBack(id, me),
      ...(notPutBack.length ? { notPutBack } : {}),
    })
  } catch (e) {
    return failure(e)
  }
}
