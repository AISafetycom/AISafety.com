/*
  "Newsletter hold", a single select on the Events and Training tables
  (Bryce, 24 Dec 2026, on save-the-dates: "I would like to list them on the
  website, but not the newsletters until it's more concrete"):

    empty                    goes in the next issue, as always
    Until details are out    on the site, not in a newsletter yet
    Site only                never in a newsletter; a person's choice

  Emptying the field is the release. The Newsletter tick is something else:
  it says a listing went out in an issue, and is no way to keep one out.
  ~/Queue/newsletter_hold.py says when "Until details are out" goes on and
  comes off; Pen, the newsletter builder and newsletter-lineup.ts go by the
  field, so a change to what it means is a change to all of them. It is ours
  alone: no page, Data API answer or chatbot reply carries it (events.ts and
  training.ts name every field they hand on). Pure.
*/

/** The field's permanent id in each table. */
export const HOLD_FIELD = {
  events: 'fldXBpUPTKDrPWBkc',
  training: 'fld2GM0Ka6CtwipVb',
} as const

/** Whether a Queue field, which goes by its name, is the hold. */
export function isHoldField(name: string): boolean {
  return name.trim().toLowerCase() === 'newsletter hold'
}

/** The option that means never, word for word as in Airtable. */
export const SITE_ONLY = 'Site only'

/** A record's hold, or null for an empty field. Anything else in the field
 *  keeps the listing out, an option added or renamed in Airtable too: one
 *  this code doesn't know must never send a listing out. */
export function holdOf(value: unknown): string | null {
  return value == null ? null : String(value).trim() || null
}

/** What the Queue calls an empty field: the listing isn't held. */
export const HOLD_NONE = 'Not held'

/** The choices the Queue offers, side by side: no hold ('') first, then the
 *  field's own options in Airtable's order. What the record holds now is
 *  always among them, an option since removed too. */
export function holdChoices(options: readonly string[], now: string): string[] {
  const all = ['', ...options]
  return all.includes(now) ? all : [...all, now]
}

/** The choice after this one, and from the last back to the first. */
export function nextHold(choices: readonly string[], now: string): string {
  return choices[(choices.indexOf(now) + 1) % choices.length] ?? ''
}
