// Email for the admin: the owner hears when someone requests access, a
// person hears when they have been approved, the owner hears (at most
// once a day) when someone else publishes the donation guide, the owner
// hears (once per outage) when Anthropic refuses the chatbot's key and (a few
// times a day at most) when one of the site's forms couldn't save what a visitor
// sent (kind "digest"), and the team (Bryce and Rob) hears about every correction or
// feedback sent through the site's own form, every newsletter problem the
// newsletter watch finds, a newsletter approval that may have gone out
// despite an error, and (at most once a day) the newsletter signup boxes
// passing their daily alert line (kind "team"; the newsletter mail since
// 10 December 2026).
//
// Sent through a small Google Apps Script web app in the aisafety.com Google
// account (source mirrored in docs/admin-mail-script.md) that accepts one JSON
// POST and sends the mail from forms@aisafety.com, the team's forms group, as
// "AISafety.com Admin" or "AISafety.com Forms" (`fromName`). Until 17 December
// 2026 the script lived in the owner's personal Google account and sent from
// his personal Gmail, which put that address in front of every visitor he
// replied to. No mail provider, no DNS changes.
//
//   ADMIN_MAIL_SCRIPT_URL   the script's /exec URL
//   ADMIN_MAIL_SECRET       shared with the script; it refuses anything else
//
// The script also limits what a leaked secret could do: a "request" or
// "digest" mail can only ever go to the owner's own address, a "team" mail
// only to the team's work addresses with the owner's Gmail on Bcc (both
// fixed in the script, which ignores the `to` sent with them), and an
// "approved" mail is a fixed template with the recipient as its only
// variable.
//
// Off until both variables are set; every send is best effort and logged,
// never something the sign-in or the approval waits on or fails over.

import type { OwnerProblem } from '@/lib/assistant/key-check'

export type MailKind = 'request' | 'approved' | 'digest' | 'team'

/** The names the script sends under; it ignores any other. */
export type MailFromName = 'AISafety.com Admin' | 'AISafety.com Forms'

export interface Mail {
  subject: string
  text: string
  html: string
  /** "AISafety.com Admin" when left out. */
  fromName?: MailFromName
  /** Who a reply goes to, when that isn't the sender: the visitor who filled
   *  in the site's form. The script uses it on "team" mail only. */
  replyTo?: string
}

export function mailConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_MAIL_SCRIPT_URL && process.env.ADMIN_MAIL_SECRET
  )
}

/** Send one email through the script. Resolves true when the script reports
 *  the mail went out; false (and a log line) otherwise. Never throws. */
export async function sendAdminMail(
  kind: MailKind,
  to: string,
  mail: Mail,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!mailConfigured()) {
    console.log(
      `[admin-mail] not configured; would have sent "${mail.subject}" (${kind})`
    )
    return false
  }
  try {
    // Apps Script answers with a 302 that fetch follows; the JSON is behind it.
    const res = await fetchImpl(process.env.ADMIN_MAIL_SCRIPT_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: process.env.ADMIN_MAIL_SECRET,
        kind,
        to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        name: mail.fromName,
        replyTo: mail.replyTo,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    })
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      emailed?: boolean
      error?: string
    }
    if (!res.ok || !body.ok || body.emailed === false) {
      console.warn(
        `[admin-mail] script did not send "${mail.subject}" (${kind}): HTTP ${res.status} ${body.error ?? ''}`
      )
      return false
    }
    return true
  } catch (err) {
    // The subject can contain a person's name, so it goes in as a %s argument
    // rather than in the format string.
    console.warn(
      '[admin-mail] could not send "%s" (%s):',
      mail.subject,
      kind,
      err
    )
    return false
  }
}

// ─── Templates ──────────────────────────────────────────────────────────────
// House style for automated mail: HTML with a plain-text twin, dates as
// "4 September 2026", real lists, short.

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function longDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/London',
    timeZoneName: 'short',
  })
}

function wrap(bodyHtml: string): string {
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">${bodyHtml}</div>`
}

/** To the owner: someone signed in with Google but isn't on the list. */
export function requestMail(p: {
  email: string
  name: string | null
  at: string
  count: number
  adminUrl: string
}): Mail {
  const who = p.name ? `${p.name} (${p.email})` : p.email
  const tries = p.count === 1 ? 'first try' : `try number ${p.count}`
  const subject = `Admin access requested by ${p.name ?? p.email}`
  const text = [
    `${who} signed in to the AISafety.com admin with Google and isn't on the list.`,
    '',
    `When: ${longDate(p.at)} (${tries})`,
    `Approve or dismiss: ${p.adminUrl}`,
    '',
    'Nothing has been granted. This email was sent by the admin itself.',
  ].join('\n')
  const html = wrap(
    `<p><strong>${esc(who)}</strong> signed in to the AISafety.com admin with Google and isn&rsquo;t on the list.</p>` +
      `<ul><li><strong>When:</strong> ${esc(longDate(p.at))} (${tries})</li>` +
      `<li><strong>Approve or dismiss:</strong> <a href="${esc(p.adminUrl)}">${esc(p.adminUrl)}</a></li></ul>` +
      `<p style="color:#666;font-size:13px">Nothing has been granted. This email was sent by the admin itself.</p>`
  )
  return { subject, text, html }
}

/** To the person: they can sign in now. Same mail whether they asked first or
 *  were added directly. Neutral voice: it comes from the admin, not a person. */
export function approvedMail(p: {
  email: string
  name: string | null
  loginUrl: string
}): Mail {
  const hi = p.name ? `Hi ${p.name.split(' ')[0]},` : 'Hi,'
  const subject = 'You now have access to the AISafety.com admin'
  const text = [
    hi,
    '',
    `Your Google account (${p.email}) now has access to the AISafety.com admin.`,
    '',
    `Sign in: ${p.loginUrl}`,
    '',
    'Use the "Sign in with Google" button and pick that account. This email was sent by the admin itself; reply to it if something looks wrong.',
  ].join('\n')
  const html = wrap(
    `<p>${esc(hi)}</p>` +
      `<p>Your Google account (<strong>${esc(p.email)}</strong>) now has access to the AISafety.com admin.</p>` +
      `<p><strong>Sign in:</strong> <a href="${esc(p.loginUrl)}">${esc(p.loginUrl)}</a></p>` +
      `<p style="color:#666;font-size:13px">Use the &ldquo;Sign in with Google&rdquo; button and pick that account. This email was sent by the admin itself; reply to it if something looks wrong.</p>`
  )
  return { subject, text, html }
}

/** "8 October 2026, 14:32 UTC": UTC, since the owner moves between time
 *  zones and a mail can't know which one he's in. */
function utcTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ]
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`
}

/** To the owner: an issue, or one wave of it, was approved for a real
 *  newsletter list on /admin/newsletter — or an approval ran into an error
 *  after ActiveCampaign was asked to schedule it, so it may be going out
 *  (`maybe`). Only the `maybe` kind is sent since 2 Oct 2026 (Bryce: no
 *  email for an ordinary approval). */
export function newsletterApprovalMail(p: {
  /** The sending campaign's name ("Events · Week 41, 2026 · wave 2/4"). */
  name: string
  listId: string
  listName: string | null
  wave: number | null
  waves: number | null
  expected: number | null
  approver: string
  /** When it was asked to go out (ISO). */
  sendAt: string
  campaignId: string | null
  held: boolean
  maybe: boolean
  /** The reason typed to send a held wave anyway. */
  override: string | null
  adminUrl: string
}): Mail {
  const people =
    p.expected == null
      ? 'an unknown number of people'
      : `${p.expected.toLocaleString('en-US')} ${p.expected === 1 ? 'person' : 'people'}`
  const list = `${p.listName ?? 'the list'} (list ${p.listId})`
  const at = utcTime(p.sendAt)
  const subject = p.maybe
    ? `Newsletter: “${p.name}” may have been scheduled – check`
    : `Newsletter approved: ${p.name} (${people})`
  const lead = p.maybe
    ? `An approval of “${p.name}” by ${p.approver} ran into an error after ActiveCampaign was asked to schedule it, so it may be going out anyway.`
    : p.held
      ? `“${p.name}” was approved by ${p.approver}. ActiveCampaign is holding it for its own review; it goes out once they approve it.`
      : `“${p.name}” was approved by ${p.approver} and is scheduled to send.`
  const rows: Array<[string, string]> = [
    [
      'Wave',
      p.wave == null ? 'none – the whole list' : `${p.wave} of ${p.waves}`,
    ],
    ['To', `${people} on ${list}`],
    ['Sends', p.held ? `once ActiveCampaign approves it` : at],
    ['Approved by', p.approver],
    ['Campaign', p.campaignId ?? 'unknown'],
    ...(p.override
      ? [
          ['Sent before its wave was due, because', p.override] as [
            string,
            string,
          ],
        ]
      : []),
  ]
  const action = p.maybe
    ? 'Check Recent sends, and cancel it there if it shouldn’t go'
    : 'To cancel it before it sends, or pause or stop it while it’s sending'
  const text = [
    lead,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    `${action}: ${p.adminUrl}`,
    '',
    'This email was sent by the admin itself, about an approval of a real newsletter list.',
  ].join('\n')
  const html = wrap(
    `<p>${esc(lead)}</p>` +
      `<ul>${rows.map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`).join('')}</ul>` +
      `<p><strong>${esc(action)}:</strong> <a href="${esc(p.adminUrl)}">${esc(p.adminUrl)}</a></p>` +
      `<p style="color:#666;font-size:13px">This email was sent by the admin itself, about an approval of a real newsletter list.</p>`
  )
  return { subject, text, html }
}

/** To the owner: someone else published the donation guide. One email
 *  covers every publish since the last one (never more than one a day). */
export function digestMail(p: {
  publishes: {
    version: number
    by: { name: string; email: string }
    at: string
    changes: string[]
  }[]
  adminUrl: string
  pageUrl: string
}): Mail {
  const n = p.publishes.length
  const names = [...new Set(p.publishes.map(x => x.by.name))].join(', ')
  const subject =
    n === 1
      ? `Donation guide published by ${names} (version ${p.publishes[0].version})`
      : `Donation guide: ${n} publishes by ${names}`
  const textBlocks = p.publishes.map(x =>
    [
      `Version ${x.version} by ${x.by.name} (${x.by.email}), ${longDate(x.at)}`,
      ...(x.changes.length
        ? x.changes.map(c => `  - ${c}`)
        : ['  - No text changes']),
    ].join('\n')
  )
  const text = [
    n === 1
      ? 'The donation guide was published from the admin.'
      : `The donation guide was published ${n} times from the admin.`,
    '',
    ...textBlocks,
    '',
    `Live page: ${p.pageUrl}`,
    `History and restore: ${p.adminUrl}`,
    '',
    'This email was sent by the admin itself, at most once a day.',
  ].join('\n')
  const htmlBlocks = p.publishes
    .map(
      x =>
        `<p><strong>Version ${x.version}</strong> by ${esc(x.by.name)} (${esc(x.by.email)}), ${esc(longDate(x.at))}</p>` +
        `<ul>${
          x.changes.length
            ? x.changes.map(c => `<li>${esc(c)}</li>`).join('')
            : '<li>No text changes</li>'
        }</ul>`
    )
    .join('')
  const html = wrap(
    `<p>${
      n === 1
        ? 'The donation guide was published from the admin.'
        : `The donation guide was published ${n} times from the admin.`
    }</p>` +
      htmlBlocks +
      `<p><strong>Live page:</strong> <a href="${esc(p.pageUrl)}">${esc(p.pageUrl)}</a><br>` +
      `<strong>History and restore:</strong> <a href="${esc(p.adminUrl)}">${esc(p.adminUrl)}</a></p>` +
      `<p style="color:#666;font-size:13px">This email was sent by the admin itself, at most once a day.</p>`
  )
  return { subject, text, html }
}

/** To the owner: the newsletter signup boxes (/events, /training, /funding,
 *  the newsletters' own pages and /newsletter) passed
 *  their daily alert line (`alertAfter` signups sent to ActiveCampaign in one
 *  UTC day). Sent once a day at most, as kind "digest". */
export function signupAlertMail(p: {
  /** 'YYYY-MM-DD', UTC. */
  day: string
  alertAfter: number
  /** Above this many in a day the boxes turn signups away. */
  cap: number
  analyticsUrl: string
}): Mail {
  const date = new Date(`${p.day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const n = (x: number) => x.toLocaleString('en-US')
  const subject = `Newsletter signups passed ${n(p.alertAfter)} today`
  const lines = [
    `More than ${n(p.alertAfter)} signups have come through the site’s newsletter signup boxes today (${date}, UTC).`,
    `That can be real interest, such as a mention somewhere popular, or a bot. For the rest of today, a new signup is only subscribed once they press the button in their welcome email, so a bot’s addresses stay off the lists. The first ${n(p.alertAfter)} were subscribed as they signed up, so if today’s newest contacts in ActiveCampaign look fake, remove them before the next issue goes out.`,
    `Above ${n(p.cap)} signups in a day, the boxes stop taking signups until midnight UTC.`,
  ]
  const footer = 'This email was sent by the site itself, at most once a day.'
  const text = [
    ...lines.flatMap(l => [l, '']),
    `Signup numbers: ${p.analyticsUrl}`,
    '',
    footer,
  ].join('\n')
  const html = wrap(
    lines.map(l => `<p>${esc(l)}</p>`).join('') +
      `<p><strong>Signup numbers:</strong> <a href="${esc(p.analyticsUrl)}">${esc(p.analyticsUrl)}</a></p>` +
      `<p style="color:#666;font-size:13px">${esc(footer)}</p>`
  )
  return { subject, text, html }
}

// What each kind of refusal means and where it is fixed. The links are the
// Claude Console pages Anthropic's own docs name for each.
const KEY_PROBLEMS: Record<
  OwnerProblem,
  {
    subject: string
    cause: (model: string) => string
    fixes: { label: string; url: string }[]
    /** A fix that isn't a page to open. */
    note?: string
  }
> = {
  limit: {
    subject: 'spending limit or credit',
    cause: () =>
      'Anthropic turned down a request that normally works. That is its answer once the account reaches the monthly spending limit set in the Claude Console, or runs out of credit.',
    fixes: [
      {
        label: 'Raise the spending limit',
        url: 'https://platform.claude.com/spending/spend-limits',
      },
      {
        label: 'Add credit',
        url: 'https://platform.claude.com/settings/billing',
      },
    ],
  },
  billing: {
    subject: 'billing problem at Anthropic',
    cause: () =>
      'Anthropic reports a problem with the account’s billing or payment details.',
    fixes: [
      {
        label: 'Billing page',
        url: 'https://platform.claude.com/settings/billing',
      },
    ],
  },
  'tier-cap': {
    subject: 'Anthropic’s monthly cap reached',
    cause: () =>
      'The account has reached the monthly spending cap Anthropic sets for its usage tier. Requests stay refused until the account moves to a higher tier or the next month starts.',
    fixes: [
      {
        label: 'Request a tier increase',
        url: 'https://platform.claude.com/spending/rate-limits',
      },
    ],
  },
  'rate-limit': {
    subject: 'Anthropic rate limit',
    cause: () =>
      'The account is at its rate limit: more is being sent each minute than Anthropic allows. Everything that uses this Anthropic account shares that allowance.',
    fixes: [
      {
        label: 'See what is using it',
        url: 'https://platform.claude.com/spending/api-usage',
      },
    ],
  },
  key: {
    subject: 'its Anthropic key is refused',
    cause: () =>
      'Anthropic no longer accepts the chatbot’s key. It may have been deleted, disabled or expired, or the account may no longer be allowed to use it.',
    fixes: [
      { label: 'API keys', url: 'https://platform.claude.com/keys/api-keys' },
    ],
    note: 'A new key goes in the site’s ANTHROPIC_API_KEY setting on Vercel, followed by a redeploy.',
  },
  model: {
    subject: 'its model is not available',
    cause: model =>
      `Anthropic says the chatbot’s model (${model}) is not available to this account.`,
    fixes: [],
    note: 'This needs a change to the site’s code (src/lib/assistant/models.ts).',
  },
  other: {
    subject: 'Anthropic is refusing its requests',
    cause: () =>
      'Anthropic turned the request down in a way this check doesn’t recognize.',
    fixes: [],
    note: 'This needs a look at the site’s logs on Vercel (search for chatbot-key-check).',
  },
}

/** To the owner: Anthropic has refused the chatbot's key on `fails` checks
 *  with none passing in between (the cron at /api/admin/chatbot/key-check;
 *  rules in src/lib/assistant/key-check.ts). Sent once per outage, and once
 *  more only if the cause changes, as kind "digest". */
export function chatbotKeyAlertMail(p: {
  problem: OwnerProblem
  /** What came back from Anthropic, in its own words. */
  message: string
  /** ISO time of the first refused check. */
  since: string
  fails: number
  /** The chatbot's model id. */
  model: string
}): Mail {
  const k = KEY_PROBLEMS[p.problem]
  const subject = `Chatbot down: ${k.subject}`
  const lines = [
    `Anthropic has refused the site chatbot’s key on ${p.fails} checks since ${longDate(p.since)}, with none passing in between. Visitors who use the chatbot get an error until this is fixed.`,
    k.cause(p.model),
    ...(p.message ? [`What came back: “${p.message}”`] : []),
    ...(k.note ? [k.note] : []),
  ]
  const footer =
    'This email was sent by the site itself, once per outage. The check runs every 10 minutes, and no email follows when it passes again.'
  const text = [
    ...lines.flatMap(l => [l, '']),
    ...k.fixes.flatMap(f => [`${f.label}: ${f.url}`, '']),
    footer,
  ].join('\n')
  const html = wrap(
    lines.map(l => `<p>${esc(l)}</p>`).join('') +
      k.fixes
        .map(
          f =>
            `<p><strong>${esc(f.label)}:</strong> <a href="${esc(f.url)}">${esc(f.url)}</a></p>`
        )
        .join('') +
      `<p style="color:#666;font-size:13px">${esc(footer)}</p>`
  )
  return { subject, text, html }
}

/** To the owner: the Fable server has stopped checking in (the cron at
 *  /api/admin/server-watch; rules in src/lib/admin/server-watch.ts). Sent
 *  once per silence and then once a day, as kind "digest"; when none of
 *  those would go out, once the server is back. */
export function serverSilentMail(p: {
  /** ISO time of the last check-in. */
  seen: string
  now: string
  /** The first email, the daily reminder, or the late one. */
  when: 'first' | 'again' | 'after'
  /** The word the server finds these emails by once it is back. */
  ref: string
}): Mail {
  const hours = Math.round((Date.parse(p.now) - Date.parse(p.seen)) / 3_600_000)
  const ago = hours <= 1 ? 'about an hour' : `about ${hours} hours`
  if (p.when === 'after') {
    const lines = [
      'Nothing for you to do: the server is back.',
      `The Fable server went silent on ${longDate(p.seen)} and is checking in with the site again. The site tried to tell you at the time, but its email didn’t go out.`,
    ]
    return {
      subject: 'The Fable server was silent, and is back',
      text: lines.join('\n\n'),
      html: wrap(
        `<p><strong>${esc(lines[0])}</strong></p><p>${esc(lines[1])}</p>`
      ),
    }
  }
  const subject =
    p.when === 'again'
      ? 'The Fable server is still silent'
      : 'The Fable server has gone silent'
  const first = 'Start a Claude Code session and paste this email.'
  const lines = [
    `The server last checked in with the site on ${longDate(p.seen)}, ${ago} ago. It should do so every 10 minutes. If it is down, Comb, Broom, and every other job on it have stopped too.`,
    'For the session: try “ssh fable”. If the server answers, only its job watch or its check-in has stopped: look at “systemctl --user status fable-job-watch.timer” and ~/logs/job-watch.log. If it doesn’t answer, see whether it is running at https://console.hetzner.cloud (Bryce signs in). ~/Server/README.md describes the server.',
  ]
  const footer = `Sent by the site itself, once when the server goes silent and then once a day. Once the server is back, this email should get the label “Already fixed”. Reference: ${p.ref}`
  const text = [first, '', ...lines.flatMap(l => [l, '']), footer].join('\n')
  const html = wrap(
    `<p><strong>${esc(first)}</strong></p>` +
      lines.map(l => `<p>${esc(l)}</p>`).join('') +
      `<p style="color:#666;font-size:13px">${esc(footer)}</p>`
  )
  return { subject, text, html }
}
