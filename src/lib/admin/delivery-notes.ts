/*
  What the visitor's browser reported about a chatbot reply, put into words
  for the conversation log: the note beside each reply and the badge on a
  conversation's row. Pure, so every case has a test.

  The log must never claim more than it knows. A reply that arrived while the
  chat was closed used to read "panel closed · not seen", which was wrong
  three ways (28 December 2026): visitors who carried on chatting were still
  "not seen", the reply streams in so part of it may have been read before the
  close, and some "closed" chats were never recorded being closed at all.
*/

import type { DeliveryByTurn, TurnDelivery } from './airtable'

/** Proof, besides the browser's own 'seen' report, that the visitor had a
 *  reply in front of them. */
export type SignOfReturn = 'click' | 'rating' | 'message'

export interface DeliveryNote {
  label: string
  /** Whether it deserves attention in the transcript. */
  warn: boolean
  /** Longer tooltip. */
  title: string
}

/** "8s", "1m 12s" — a time-since-send for the delivery notes, coarser than
 *  the log's latency figures because these mark moments a person did
 *  something. */
export function formatElapsed(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return `${m}m ${s - m * 60}s`
}

/** What else on the row shows the visitor had the reply at `turnIndex` in
 *  front of them: they opened something in it, rated it, or sent another
 *  message after it. Every key is a position in the visitor's own message
 *  list. `positions` is any further positions the row knows of, so a later
 *  message counts even when its own delivery report never arrived. */
export function signOfReturn(
  turnIndex: number,
  row: {
    delivery: DeliveryByTurn
    clicked: string[]
    ratings: Record<string, unknown>
    positions?: unknown[]
  }
): SignOfReturn | undefined {
  // Clicks from before they were scoped to a reply have no "<turn>:" and
  // can't be pinned to this one.
  if (row.clicked.some(key => key.startsWith(`${turnIndex}:`))) return 'click'
  if (row.ratings[String(turnIndex)] != null) return 'rating'
  const later = [
    ...Object.keys(row.delivery).map(Number),
    ...(row.positions ?? []),
  ].some(n => typeof n === 'number' && n > turnIndex)
  return later ? 'message' : undefined
}

const SIGN_LABEL: Record<SignOfReturn, string> = {
  click: 'clicked something in it',
  rating: 'rated it',
  message: 'sent another message',
}

/** A reply that failed and then arrived in full on a retry (Try again, or the
 *  same message sent again) carries both outcomes, because every report for
 *  one reply position merges into the same entry. Only a re-send at that
 *  position can follow a failure, so `received` next to an error, stop or
 *  page-leave means the retry worked. Returns a note on the failed try, or
 *  undefined when the reply wasn't retried. */
function failedTryBeforeRetry(d: TurnDelivery): string | undefined {
  if (d.received == null) return undefined
  if (d.error != null) {
    const hidden =
      d.tabHidden != null && d.tabHidden < d.error
        ? `, after the tab was hidden at ${formatElapsed(d.tabHidden)}`
        : ''
    const what = d.errorText ? ` — ${d.errorText}` : ''
    return `an earlier try failed at ${formatElapsed(d.error)}${hidden}${what}`
  }
  if (d.left != null) {
    return `an earlier try was cut off when the page was left at ${formatElapsed(d.left)}`
  }
  if (d.stopped != null) {
    return `an earlier try was stopped at ${formatElapsed(d.stopped)}`
  }
  return undefined
}

interface OutOfView {
  /** 'back' — we know they had it in front of them; 'no-sign' — they went
   *  away and nothing shows them returning; 'unknown' — the chat counted as
   *  closed but we never saw it being closed, so neither can be said. */
  status: 'back' | 'no-sign' | 'unknown'
  /** Goes after "received in 16s". Absent when there is nothing to add. */
  label?: string
  title: string
}

/** The story of a reply that arrived with the chat closed or the tab in the
 *  background. Undefined when it arrived in view. */
function outOfView(
  d: TurnDelivery,
  sign: SignOfReturn | undefined
): OutOfView | undefined {
  if (d.received == null) return undefined
  const panelShut = d.panelOpen === false
  if (!panelShut && d.tabVisible !== false) return undefined

  // On a retried reply the close may date from the failed try, whose times
  // count from a different send, so the time is left out.
  const retried = failedTryBeforeRetry(d) != null
  const at = (ms: number) => (retried ? '' : ` at ${formatElapsed(ms)}`)
  const went =
    panelShut && d.panelClosed != null
      ? `closed the chat${at(d.panelClosed)}`
      : d.tabHidden != null
        ? `switched away${at(d.tabHidden)}`
        : panelShut
          ? undefined
          : 'tab in the background'
  const how =
    panelShut && d.panelClosed != null
      ? 'The visitor closed the chat before the whole reply had arrived'
      : panelShut && d.tabHidden == null
        ? 'The chat already counted as closed when this message was sent, and we have no record of the visitor closing it'
        : 'The whole reply arrived while the visitor was in another tab or app'

  if (d.seen != null) {
    return {
      status: 'back',
      label: went
        ? `${went} · came back at ${formatElapsed(d.seen)}`
        : `seen at ${formatElapsed(d.seen)}`,
      title: `${how}. They had it in view again ${formatElapsed(d.seen)} after sending their message`,
    }
  }
  if (sign) {
    return {
      status: 'back',
      // With no recorded close there is nothing for them to come back from:
      // they simply carried on, and the arrival time says it all.
      label: went && `${went} · came back (${SIGN_LABEL[sign]})`,
      title: `${how}. They ${SIGN_LABEL[sign]}${sign === 'message' ? ' afterwards' : ''}, so they had the chat in front of them`,
    }
  }
  // The browser reports a return only once the chat opens again. When it
  // counted as closed from the start, that report can't be relied on.
  if (panelShut && d.panelClosed == null) {
    return {
      status: 'unknown',
      label: 'can’t tell if they saw it',
      title:
        'The chat already counted as closed when this message was sent, and we have no record of the visitor closing it. It may be a bot, or someone typing into the chat with the keyboard while it was hidden',
    }
  }
  return {
    status: 'no-sign',
    label: `${went} · no sign they came back`,
    title: `${how}, and nothing shows them coming back to it. They may still have read the part that arrived before that`,
  }
}

/** The visitor-side story of one reply, for the transcript. Undefined when
 *  the browser reported nothing for the turn (older rows, excluded browsers,
 *  or a report that never arrived). */
export function describeDelivery(
  d: TurnDelivery | undefined,
  sign?: SignOfReturn
): DeliveryNote | undefined {
  if (!d) return undefined
  const failedTry = failedTryBeforeRetry(d)
  if (failedTry) {
    const base = `received in ${formatElapsed(d.received!)} on a retry · ${failedTry}`
    const away = outOfView(d, sign)
    return {
      label: away?.label ? `${base} · ${away.label}` : base,
      warn: away?.status === 'no-sign',
      title:
        'An earlier try failed (the visitor saw an error, pressed Stop, or left the page) and they tried again. The retry arrived in full — its time is measured from when they re-sent the message' +
        (away ? `\n\n${away.title}` : '') +
        (d.errorText
          ? `\n\nWhat the browser reported on the failed try: ${d.errorText}`
          : ''),
    }
  }
  if (d.left != null) {
    return {
      label: `left the page at ${formatElapsed(d.left)}`,
      warn: true,
      title:
        'The visitor closed the tab or navigated away while the reply was still streaming — they did not get the whole answer',
    }
  }
  if (d.stopped != null) {
    return {
      label: `stopped at ${formatElapsed(d.stopped)}`,
      warn: false,
      title: 'The visitor pressed Stop (or cleared the chat) mid-reply',
    }
  }
  if (d.error != null) {
    const at = `failed in the browser at ${formatElapsed(d.error)}`
    return {
      label: d.errorText ? `${at} — ${d.errorText}` : at,
      warn: true,
      title:
        "The visitor's browser hit an error before the reply finished (network drop, or the server sent an error) — they saw an error message" +
        (d.errorText ? `\n\nWhat the browser reported: ${d.errorText}` : ''),
    }
  }
  if (d.received != null) {
    const base = `received in ${formatElapsed(d.received)}`
    const away = outOfView(d, sign)
    if (away) {
      return {
        label: away.label ? `${base} · ${away.label}` : base,
        warn: away.status === 'no-sign',
        title: away.title,
      }
    }
    const detail =
      d.panelClosed != null
        ? ` (closed the chat at ${formatElapsed(d.panelClosed)}, reopened it before it finished)`
        : d.tabHidden != null
          ? ` (switched away at ${formatElapsed(d.tabHidden)}, back before it finished)`
          : ''
    return {
      label: base + detail,
      warn: false,
      title:
        'The whole reply arrived in the visitor’s browser with the chat open and the tab visible — measured from when they sent the message',
    }
  }
  if (d.seen != null) {
    // A 'seen' without its outcome — the outcome report was lost. Say what
    // we know rather than nothing.
    return {
      label: `seen at ${formatElapsed(d.seen)}`,
      warn: false,
      title:
        'The visitor brought this reply into view (the browser’s earlier report on how it arrived did not reach us)',
    }
  }
  return undefined
}

/** Row-header badge for the latest turn: only the cases worth flagging when
 *  skimming (the transcript carries the full note per reply). */
export function deliveryBadge(
  d: TurnDelivery | undefined,
  sign?: SignOfReturn
): { text: string; title: string } | undefined {
  if (!d) return undefined
  // A failed try the visitor retried successfully isn't worth a badge: they
  // got the reply. Only a retry they may never have seen (below) still is.
  const retried = failedTryBeforeRetry(d) != null
  if (d.left != null && !retried) {
    return {
      text: 'LEFT MID-REPLY',
      title:
        'The visitor closed the tab or navigated away while the reply was still streaming',
    }
  }
  if (d.stopped != null && !retried) {
    return { text: 'STOPPED', title: 'The visitor pressed Stop mid-reply' }
  }
  if (d.error != null && !retried) {
    return {
      text: 'NOT DELIVERED',
      title:
        "The visitor's browser hit an error before the reply finished — they saw an error message" +
        (d.errorText ? `\n\nWhat the browser reported: ${d.errorText}` : ''),
    }
  }
  const away = outOfView(d, sign)
  if (away?.status === 'no-sign') {
    return { text: 'MAYBE UNSEEN', title: away.title }
  }
  return undefined
}
