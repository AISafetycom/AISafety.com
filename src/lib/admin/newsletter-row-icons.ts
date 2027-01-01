/*
  The icon a line of a newsletter card gets when its text is typed by hand on
  /admin/newsletter (1 January 2027: an event's "Free" changed to "$20" kept
  the crossed-out money). newsletter.ts SLOTS says which rule a line uses.

  For text the site writes itself, each rule gives the icon the site's own card
  draws (events/card.ts, training/card.ts, funding/card.ts; held to them by
  newsletter-changes.test.ts). Other text changes the icon only when it plainly
  says one thing. Where it says nothing ("See the website") or both ("Round 1
  closed, round 2 open"), the line keeps the icon it has (`now`; absent on a
  line being added, which gets the usual one): a wrong icon is worse than an
  unchanged one. So each rule has the words for one icon and the words for the
  other, and a missing wording costs little; a loose one costs more.
*/

type IconRule = (text: string, now?: string) => string

const any = (...parts: string[]) => new RegExp(parts.join('|'), 'i')

/* ─── Location: pin, computer ───────────────────────────────────────── */

const ONLINE = '(?:online|remote|virtual)'
/** "Online", "Fully online", "Online (US evenings)"; not "Online (or London)". */
const ONLY_ONLINE_RE = any(
  `^(?:(?:fully|entirely|100%) )?${ONLINE}(?: only| event| course)?(?: via \\w+)?(?: \\((?!(?:or|and|plus|with)\\b|[&+]|[^)]*\\bin\\b)[^)]*\\))?$`
)
/** "Online & Berlin", "Online, then London", "London or online": a name, so
 *  not "Online and self-paced". */
const AND_A_PLACE_RE =
  /^(?:Online|Remote|Virtual),? ?(?:[&+/]|and|or|then|plus) ?(?:in )?(?!Remote|Virtual|Zoom|Discord|Slack)[A-Z]|^(?!Live|Zoom|Online|Remote|Virtual)[A-Z].* ?(?:[&+/]|\b(?:and|or)) ?(?:online|remote|virtual)$/
/** Any line without these is taken for a place: names can't be listed. */
const NOT_A_PLACE_RE =
  /\b(?:online|remote|virtual|zoom|discord|slack|google meet|teams|youtube|webinar|live ?stream\w*|hybrid|anywhere|worldwide|global|self-paced|gather town|(?:video )?call|flexible|tb[acd]|to be \w+|website)\b/i

export const placeIcon: IconRule = (t, now = 'pin') => {
  if (ONLY_ONLINE_RE.test(t)) return 'computer'
  const main = t.replace(/ ?\([^)]*\)/g, '')
  return AND_A_PLACE_RE.test(main) || !NOT_A_PLACE_RE.test(main) ? 'pin' : now
}

/* ─── Applications and a funder's status: open, or not ──────────────── */

const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b'
/** A day, month or season to come; not the start of a stretch of time
 *  ("May – June", "Jan 1 to Feb 5"). */
const LATER = `(?:(?:early|mid|late|later in|next|this|the|mon|tues?|wed|thu(?:rs)?|fri|sat|sun)[ -])?(?:\\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}|${MONTH}(?: \\d{1,2}\\b)?|(?:next|later)\\b|(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|(?:spring|summer|autumn|fall|winter)\\b|q[1-4]\\b|20\\d\\d\\b)(?!(?: \\d{1,2})?(?:,? \\d{4})?\\s*(?:[–-]|(?:to|through|until)\\b))`
const APPLICATIONS =
  '(?:applications?|registrations?|sign-?ups?|proposals|submissions|tickets|expressions of interest)'

/** Closed, or not open yet. */
const SHUT_RE = new RegExp(
  [
    "(?:\\bnot|n['’]t|\\bno longer|\\bno new)(?: \\w+){0,2} (?:open(?! to\\b(?! (?:new )?applications))|accepting|taking|applications)\\b",
    '\\bno (?:open |current )?(?:calls|rounds|programs|applications)\\b(?: (?:are )?(?:currently )?open\\b)?|\\byet to open\\b',
    '(?<!\\b(?:not|early[- ]bird) )\\bclosed\\b|\\b(?:paused|on hold|(?<!\\b(?:almost|nearly|early[- ]bird|in[- ]person) )sold out|fully booked|(?:is|are|registration) (?:now )?full)\\b|^full$',
    `\\bdeadline (?:has )?passed\\b|\\b${APPLICATIONS} (?:have |has )?ended\\b`,
    '\\breopen(?:s|ing)?\\b|\\b(?:open|opens|opening) soon\\b|^coming soon\\b',
    `\\b${APPLICATIONS} coming soon\\b`,
    `\\bopen(?:s|ing)? (?:(?:on|in|from|by|again in) )?${LATER}|^opens\\b|\\b${APPLICATIONS} opens?\\b(?= (?:when|once|after)\\b)`,
    `\\b(?:(?:apply|register) from|${APPLICATIONS} starts?(?: on| in)?) ${LATER}`,
  ].join('|'),
  'gi'
)
/** Open now: a date to apply by, rolling, or "open" with nothing after it that
 *  could change what it means ("Open to everyone" may be who, not when). */
const OPEN_RE = any(
  `\\b(?:apply|register|rsvp|sign up|submit|due|${APPLICATIONS})\\b(?:(?!\\bopen\\b)[^.,;]){0,40} (?:by|before) (?!invit|nominat|referral|e-?mail)`,
  `\\b(?:open|accept(?:ing|ed)|apply|register|extended)\\b[^.,;]* (?:until|till|through)\\b|(?<!\\bwere )\\bdue (?:\\d|${MONTH})`,
  `(?<!\\b(?:previous|last|past) )\\bdeadline(?: (?:is|extended|extended to))?:? (?:\\d|${MONTH})`,
  `\\brolling\\b|\\bany ?time\\b|\\bcloses?\\b|\\bclosing (?:soon|on|date|\\d|next|${MONTH})`,
  '(?<!\\bnot )\\b(?:now|currently) (?:open|accepting)\\b|[,;] (?!when|once|if|not)(?:\\w+ ){0,3}open$|^accepting \\w+$|^apply now\\b',
  `^(?:${APPLICATIONS} (?:are |is )?|always )?open(?: now| (?:for|to) (?:applications|proposals)| (?:all )?year(?:[- ]round)?)?(?=$|[,;:]| [(–-])`
)

/** What is left once the closed words are out tells whether it says both:
 *  nothing in "Applications not yet open", "open until" in "Round 1 closed,
 *  round 2 open until 5 Feb". */
const openness = (t: string) => {
  const rest = t.replace(SHUT_RE, ' ')
  const open = OPEN_RE.test(rest)
  const shut = rest !== t
  return open === shut ? null : open
}

const openIcon =
  (yes: string, no: string): IconRule =>
  (t, now = yes) => {
    const open = openness(t)
    return open === null ? now : open ? yes : no
  }

export const applyIcon = openIcon('paper', 'paper-closed')

const INVITE_ONLY_RE =
  /(?<!\b(?:no longer|not|was|were|previously) )\binvit(?:e|ation)[- ]only\b|^(?:applications )?by invitation\b(?! to\b)|\binvited \w+ only\b/i

const fundIcon = openIcon('form-check', 'form-pause')
export const statusIcon: IconRule = (t, now = 'form-check') =>
  /\binvit/i.test(t)
    ? INVITE_ONLY_RE.test(t)
      ? 'paper-with-x'
      : now
    : fundIcon(t, now)

/* ─── Money: an event's cost, a program's stipend ───────────────────── */

const CURRENCY =
  '(?:USD|EUR|GBP|CHF|AUD|CAD|NZD|SGD|HKD|JPY|INR|SEK|NOK|DKK|PLN|CZK)'
/** Without a comma after it: "$300, scholarships available". */
const NUMBER = '\\d(?:[\\d.,]*\\d)?(?:[km]\\b)?\\+?'
const AMOUNT = `(?:(?:[$€£¥₹]|\\bRs\\.?|\\b${CURRENCY}) ?${NUMBER}|(?<![\\d.,])${NUMBER} ?(?:[$€£]|(?:${CURRENCY}|euros?|(?:US )?dollars?|pounds?|francs?|yen|kr)\\b))`
const AMOUNT_RE = new RegExp(AMOUNT, 'gi')
/** An amount nobody is charged: "Free, $500 in prizes", "Free (normally
 *  $200)"; not the price in "$300, scholarships available". */
const GIFT =
  '(?:prizes?(?: pool)?|awards?|grants?|stipends?|scholarships?|bursar(?:y|ies)|support|reimburs\\w+|credits?|deposit|donations?)'
const NOT_A_PRICE_RE = new RegExp(
  `${AMOUNT}(?: (?!with|plus|including|entry|tickets?|fee)\\w+){0,2} ${GIFT}\\b|${AMOUNT} for travel\\b|\\b(?:${GIFT}|covered):?(?: \\(?(?:of|up to|worth))* \\(?${AMOUNT}|\\b(?:normally|usually|was|worth|valued at) ${AMOUNT}`,
  'gi'
)
const amountIn = (t: string) =>
  (t.match(AMOUNT_RE) ?? []).some(amount => /[1-9]/.test(amount))

const PAID_RE =
  /\bpay to attend\b|^(?:paid|ticketed)\b|^(?:(?:a )?small|registration|entry|admission) fee\b|\bpaid (?:for (?:everyone|others|non)|in person|online)|\b(?:not|no longer|isn['’]t)(?: an?)? free\b/i
/** Free for everyone: "Free", "Entry is free, registration required". Not
 *  "Free for students", "Free online", "Free until 5 February". */
const FREE_RE = new RegExp(
  [
    '^(?:(?:entry|admission|attendance|registration|participation|event|cost|price|tickets?)(?: is| are|:)? )?',
    '(?:(?:totally|completely|entirely|always) )?',
    '(?:free|no (?:(?!booking|application)\\w+ )?(?:cost|charge|fee)s?|[$€£]0)',
    '(?: of charge| to (?:attend|join|enter|register|all|everyone)| and open to (?:all|everyone|the public)| entry| admission| attendance| registration| tickets?| event| for (?:all|everyone|(?:all )?(?:participants|attendees)))?',
    '(?:$|[,;.!](?: |$)| ?\\((?!for|with)| [–-] )',
    '(?!.*\\b(?:pay|paid|only|if|until|first|otherwise|others|students?|members?)\\b)',
  ].join(''),
  'i'
)

/** The site's card crosses the money out only when every price is free. The
 *  tag of an email built before 26 November 2026 never was, and stays. */
export const costIcon: IconRule = (t, now = 'money') => {
  if (now === 'tag') return now
  if (PAID_RE.test(t) || amountIn(t.replace(NOT_A_PRICE_RE, ' ')))
    return 'money'
  return FREE_RE.test(t) ? 'money-off' : now
}

const NO_STIPEND_RE = any(
  '(?:\\b(?:no|without(?: a)?|zero)|[$€£]0) (?:\\w+ )?stipends?\\b(?! (?:cap|limit)\\b)',
  '\\bstipend:? (?:none|no|unavailable|not (?:included|provided|offered|available|paid))\\b',
  "(?:\\bnot|n['’]t) (?:include|offer|provide) a stipend\\b",
  "\\bunpaid\\b|(?:\\bnot|n['’]t) (?:an? |fully |currently )?(?:paid|funded)\\b|\\bself-funded\\b|^(?:none|no)$"
)

export const stipendIcon: IconRule = (t, now = 'money') => {
  const rest = t.replace(NO_STIPEND_RE, ' ')
  const fee = /\b(?:fee|tuition|costs?)\b/i.test(rest)
  const stipend =
    /\bstipends?\b(?! (?:not|tb[acd]|to be)\b)/i.test(rest) ||
    (amountIn(rest) && !fee)
  if (rest !== t) return stipend ? now : 'money-off'
  return stipend || /(?<!\bnot |n['’]t )\b(?:covered|paid|funded)\b/i.test(t)
    ? 'money'
    : now
}

/* ─── A program's hours and entry bar ───────────────────────────────── */

/** "Part-time", "10 hours a week (part-time)"; not "Full-time students
 *  welcome" or "Fits around a full-time job". */
const timeRe = (word: string) =>
  any(
    `(?:^|[(,;] ?|\\b(?:week|hours) )${word}[- ]time\\b(?! (?:jobs?|work|stud\\w+|roles?|employment|possible|option\\w*)\\b)`
  )
const FULL_TIME_RE = timeRe('full')
const PART_TIME_RE = timeRe('part')

export const hoursIcon: IconRule = (t, now = 'timer') => {
  if (/\bfull\b/i.test(t) && /\bpart\b/i.test(t)) return now
  if (FULL_TIME_RE.test(t)) return 'timer'
  return PART_TIME_RE.test(t) ? 'timer-half' : now
}

/** "Entry bar: low", "High entry bar", "Medium"; not "Entry bar: high school
 *  students welcome" or "Entry bar: low to high". */
const ENTRY_RE =
  /(?:^|\bbar:? )(?:(?:very|fairly|quite|relatively) )?(low|mid|medium|high)(?:$|[;(]|,(?! (?:mid|medium|high))| \(| entry bar\b)/i

export const entryIcon: IconRule = (t, now = 'entry-mid') => {
  const level = ENTRY_RE.exec(t)?.[1].toLowerCase()
  if (!level) return now
  return level === 'medium' ? 'entry-mid' : `entry-${level}`
}
