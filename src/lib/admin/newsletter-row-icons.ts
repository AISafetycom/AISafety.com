/*
  The icon a line of a newsletter card gets when its text is typed by hand on
  /admin/newsletter (1 January 2027: an event's "Free" changed to "$20" kept
  the crossed-out money). newsletter.ts SLOTS says which rule a line uses.

  For text the site writes itself, each rule gives the icon the site's own card
  draws (events/card.ts, training/card.ts, funding/card.ts; held to them by
  newsletter-changes.test.ts). For anything else the icon changes only when the
  words say so: text that doesn't tell ("See the website") keeps the icon the
  line has (`now`; absent on a line being added, which gets the usual one). A
  wrong icon is worse than an unchanged one, so when adding words, add ones
  that can't mean the opposite.
*/

type IconRule = (text: string, now?: string) => string

/* ─── Location: pin, computer ───────────────────────────────────────── */

const ONLINE = '(?:online|remote(?:ly)?|virtual(?:ly)?|zoom)'
const ONLINE_RE = new RegExp(`\\b${ONLINE}\\b`, 'i')
/** "Online & Berlin", "London or online", "Online, then London". */
const ONLINE_AND_PLACE_RE = new RegExp(
  `\\b${ONLINE}\\s*(?:[&+/]|,?\\s*(?:and|or)\\b)|(?:[&+/]|\\b(?:and|or))\\s*${ONLINE}\\b|\\b(?:then|plus|followed by)\\b`,
  'i'
)
/** "Online", "Fully online", "Online (US evenings)". */
const ONLY_ONLINE_RE = new RegExp(
  `^(?:(?:fully|entirely|100%) )?${ONLINE}(?: only)?(?:$| ?\\()`,
  'i'
)

export const placeIcon: IconRule = (t, now = 'pin') => {
  if (!ONLINE_RE.test(t) || ONLINE_AND_PLACE_RE.test(t)) return 'pin'
  return ONLY_ONLINE_RE.test(t) ? 'computer' : now
}

/* ─── Applications and a funder's status: open, or not ──────────────── */

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b'
/** A day, month or season to come, but not the start of a stretch of time:
 *  "5 February", "late March", "next month"; not "May – June". */
const DAY = `(?:(?:early|mid|late|later in|next)[ -])?(?:\\d{1,2} ${MONTH}|${MONTH}|next\\b|later\\b|(?:week|month|year)\\b|(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|(?:spring|summer|autumn|fall|winter)\\b|20\\d\\d\\b)(?!(?: \\d{4})?\\s*(?:[–-]|to\\b|until\\b))`
/** Closed, or not open yet: "Applications open 5 February" is a day to come,
 *  "Applications open until 5 February" isn't. */
const NOT_OPEN_RE = new RegExp(
  [
    "(?:\\bnot|n['’]t|\\bno longer)(?: \\w+){0,2} (?:open|accepting|taking)\\b",
    '(?<!\\bnot )\\bclosed\\b|\\b(?:paused|on hold|ended|passed|sold out|fully booked|(?:is|are) full)\\b',
    '\\breopen|\\bopen(?:s|ing)\\b|\\b(?:open|coming) soon\\b',
    `\\bopen (?:(?:on|in|from) )?${DAY}`,
    `\\b(?:(?:apply|register) from|(?:applications|registration|sign-?ups?) starts?(?: on| in)?) ${DAY}`,
  ].join('|'),
  'i'
)
const OPEN_RE =
  /\b(?:by|until|deadline|rolling|any ?time)\b|\bclos(?:e|es|ing)\b|\b(?:now|currently) (?:open|accepting)\b|\bopen(?: now)?$/i

export const applyIcon: IconRule = (t, now = 'paper') =>
  NOT_OPEN_RE.test(t) ? 'paper-closed' : OPEN_RE.test(t) ? 'paper' : now

export const statusIcon: IconRule = (t, now = 'form-check') =>
  /\binvit(?:e|ed|ation)\b/i.test(t)
    ? 'paper-with-x'
    : NOT_OPEN_RE.test(t)
      ? 'form-pause'
      : OPEN_RE.test(t)
        ? 'form-check'
        : now

/* ─── Money: an event's cost, a program's stipend ───────────────────── */

/** An amount above zero: "$20", "20 EUR". */
const AMOUNT_RE =
  /[$€£¥₹]\s?[\d.,]*[1-9]|\b(?:USD|EUR|GBP|CHF|AUD|CAD|NZD|SGD)\s?[1-9]|\b[1-9][\d.,]*\s?(?:USD|EUR|GBP|CHF|AUD|CAD|NZD|SGD|euros?|dollars?|pounds?)\b/i
/** An amount people are given, not charged: "Free, $500 in prizes". */
const GIVEN_RE = /\b(?:prizes?|awards?|grants?|stipends?|scholarships?)\b/i
const FREE_RE =
  /(?<!\bnot )\bfree\b|\bno (?:\w+ )?(?:cost|charge|fee)s?\b|[$€£]0(?![\d.,]*[1-9])/i

/** Crossed out only when it's free for everyone: not for "Free, Pay to
 *  attend" or "Free for students, otherwise $20". The tag of an email built
 *  before 26 November 2026 is never crossed out, and stays. */
export const costIcon: IconRule = (t, now = 'money') => {
  if (now === 'tag') return now
  const price =
    /\b(?:pay to attend|paid for (?:everyone|others|non))/i.test(t) ||
    (AMOUNT_RE.test(t) && !GIVEN_RE.test(t))
  if (FREE_RE.test(t)) return price ? 'money' : 'money-off'
  return price || /\b(?:pay|paid|tickets?)\b/i.test(t) ? 'money' : now
}

const NO_STIPEND_RE =
  /\b(?:no|without a|zero) stipend\b|\bstipend:? (?:none|no|not)\b|\bunpaid\b|\bnot (?:paid|funded)\b|\bself-funded\b|^(?:none|no)$/i

export const stipendIcon: IconRule = (t, now = 'money') =>
  NO_STIPEND_RE.test(t)
    ? 'money-off'
    : AMOUNT_RE.test(t) || /\b(?:stipend|covered|paid|funded)\b/i.test(t)
      ? 'money'
      : now

/* ─── A program's hours and entry bar ───────────────────────────────── */

export const hoursIcon: IconRule = (t, now = 'timer') => {
  const part = /\bpart[- ]time\b/i.test(t)
  const full = /\bfull(?:[- ]time| or)\b/i.test(t)
  if (part === full) return now
  return part ? 'timer-half' : 'timer'
}

/** "Entry bar: low", "High entry bar", "Medium"; not "Entry bar: high school
 *  students welcome". */
const ENTRY_RE =
  /(?:^|\bbar:? )(?:(?:very|fairly|quite|relatively) )?(low|mid|medium|high)(?:$|[,;(]| \(| to\b| entry bar\b)/i

export const entryIcon: IconRule = (t, now = 'entry-mid') => {
  const level = ENTRY_RE.exec(t)?.[1].toLowerCase()
  if (!level) return now
  return level === 'medium' ? 'entry-mid' : `entry-${level}`
}
