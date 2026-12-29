import { NextRequest, after } from 'next/server'
import {
  createRow,
  emailTeam,
  hourlyLimit,
  writesEnabled,
} from '@/lib/site-form'
import {
  parseSuggestion,
  SUGGEST_PAGES,
  suggestionFields,
  suggestionMail,
  type LogoOutcome,
} from '@/lib/suggest-listing'
import { prepareLogo, uploadLogo } from '@/lib/suggest-logo'

// The listing suggestion form (/suggest) posts here, as a multipart form
// because of the logo. A suggestion becomes an unpublished row in its page's
// own Airtable table, as with the Airtable forms before it, so Comb and the
// Queue pick it up as they did, and an email to the team.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FORM = 'suggest'

// Someone who runs several programs can suggest them all in one go.
const withinLimit = hourlyLimit(FORM, 10)

/** What the form needs to know once it's saved. */
const done = (logo: LogoOutcome) => Response.json({ logo })

export async function POST(req: NextRequest) {
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return new Response('invalid form', { status: 400 })
  }

  // Honeypot filled in → almost certainly a bot. Pretend success so it
  // doesn't learn to adapt; nothing is stored or emailed.
  const honeypot = form.get('website')
  if (typeof honeypot === 'string' && honeypot.trim()) return done('none')

  const parsed = parseSuggestion(form)
  if (!parsed.ok) return new Response(parsed.error, { status: 400 })
  const { suggestion } = parsed

  if (!(await withinLimit(req.headers))) {
    return new Response('rate limited', { status: 429 })
  }

  // Before anything is saved, so a file that won't do can be changed.
  const file = form.get('logo')
  const logo = file instanceof Blob ? await prepareLogo(file) : null
  if (file && !logo) return new Response('bad logo', { status: 422 })

  const { table, fields } = suggestionFields(suggestion)

  if (!writesEnabled()) {
    console.log(
      `[${FORM}] not the live site; would save to ${table}:`,
      fields,
      logo ? `with ${logo.filename}` : 'without a logo'
    )
    return done(logo ? 'saved' : 'none')
  }

  // Await the write: the visitor needs to know it was saved before the form
  // says thanks.
  const saved = await createRow(FORM, table, fields)
  if (!saved.ok) return saved.response

  // The suggestion counts without its logo, so a failure here is told, not
  // sent back to try again.
  let outcome: LogoOutcome = 'none'
  if (logo) {
    const field = SUGGEST_PAGES[suggestion.page].fields.logo
    outcome = (await uploadLogo(saved.recordId, field, logo))
      ? 'saved'
      : 'failed'
  }

  // The email isn't something the visitor waits for.
  after(() =>
    emailTeam(
      FORM,
      suggestionMail(suggestion, saved.recordUrl, outcome),
      saved.recordUrl
    )
  )

  return done(outcome)
}
