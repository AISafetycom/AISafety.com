import { describe, expect, it } from 'vitest'
import {
  SITE_CONTACT,
  SITE_CORRECTIONS,
  SITE_FEEDBACK,
  airtableFields,
  messageText,
  ownerMail,
  pageLink,
  parseSubmission,
  queueLink,
  type Submission,
} from './site-feedback'

const fromCard = {
  kind: 'correction',
  text: 'The deadline moved to 3 December.',
  quote: 'Apply by 1 December',
  path: '/events',
  listingName: 'AI Safety Camp',
  listingId: 'recAbCdEfGhIjKlMn',
  resource: 'Events',
  email: 'ada@example.org',
}

function parsed(body: unknown): Submission {
  const result = parseSubmission(body)
  if (!result.ok) throw new Error(result.error)
  return result.submission
}

describe('parseSubmission', () => {
  it('accepts a correction from a card, trimmed', () => {
    expect(
      parsed({ ...fromCard, text: '  The deadline moved to 3 December.\n' })
    ).toEqual(fromCard)
  })

  it('accepts feedback with only text and a page, and drops a resource', () => {
    expect(
      parsed({
        kind: 'feedback',
        text: 'Love the site',
        path: '/',
        resource: 'Events',
      })
    ).toEqual({ kind: 'feedback', text: 'Love the site', path: '/' })
  })

  it('puts a multi-line quote on one line', () => {
    expect(parsed({ ...fromCard, quote: 'Apply\n  by 1 December' }).quote).toBe(
      'Apply by 1 December'
    )
  })

  it.each([
    ['an unknown kind', { kind: 'spam' }],
    ['no text', { text: '   ' }],
    ['text over 5,000 characters', { text: 'x'.repeat(5001) }],
    ['a path that is a full address', { path: 'https://evil.example/' }],
    ['a path with a query', { path: '/events?x=1' }],
    ['an odd view', { view: 'Recurring<script>' }],
    ['a listing id that is not a record id', { listingId: 'rec123' }],
    ['a resource Airtable has no choice for', { resource: 'Jobs' }],
    ['an email without a domain', { email: 'ada@' }],
    ['a quote over 600 characters', { quote: 'x'.repeat(601) }],
  ])('refuses %s', (_why, change) => {
    expect(parseSubmission({ ...fromCard, ...change }).ok).toBe(false)
  })

  it('accepts a message to the team, without a quote, listing or page choice', () => {
    expect(
      parsed({
        kind: 'contact',
        text: 'Could you add an online group?',
        path: '/about',
        email: 'ada@example.org',
        quote: 'Get in touch',
        listingName: 'AI Safety Camp',
        listingId: 'recAbCdEfGhIjKlMn',
        resource: 'Events',
      })
    ).toEqual({
      kind: 'contact',
      text: 'Could you add an online group?',
      path: '/about',
      email: 'ada@example.org',
    })
  })

  it('takes a message to the team with no email', () => {
    expect(
      parseSubmission({ kind: 'contact', text: 'Hello', path: '/about' }).ok
    ).toBe(true)
  })

  it('refuses something that is not an object', () => {
    expect(parseSubmission('hello').ok).toBe(false)
    expect(parseSubmission(null).ok).toBe(false)
  })
})

describe('what a submission becomes', () => {
  const card = parsed(fromCard)

  it('links back to the card, on the live site', () => {
    expect(pageLink(card)).toBe('https://aisafety.com/events#recAbCdEfGhIjKlMn')
    expect(
      pageLink(parsed({ ...fromCard, path: '/training', view: 'recurring' }))
    ).toBe('https://aisafety.com/training?view=recurring#recAbCdEfGhIjKlMn')
  })

  it('starts the message with the quote and link, as the prefilled Airtable form did', () => {
    expect(messageText(card)).toBe(
      '"Apply by 1 December"\nhttps://aisafety.com/events#recAbCdEfGhIjKlMn\n\nThe deadline moved to 3 December.'
    )
    expect(messageText(parsed({ ...fromCard, quote: undefined }))).toBe(
      'The deadline moved to 3 December.'
    )
  })

  it('fills the Site corrections fields by id, with the page the visitor was on', () => {
    expect(airtableFields(card)).toEqual({
      table: SITE_CORRECTIONS.table,
      fields: {
        [SITE_CORRECTIONS.correction]: messageText(card),
        [SITE_CORRECTIONS.page]: 'events',
        [SITE_CORRECTIONS.resource]: 'Events',
        [SITE_CORRECTIONS.listingName]: 'AI Safety Camp',
        [SITE_CORRECTIONS.email]: 'ada@example.org',
      },
    })
  })

  it('fills the Site feedback fields by id, with the page as the footer link recorded it', () => {
    const feedback = parsed({ kind: 'feedback', text: 'Hi', path: '/' })
    expect(airtableFields(feedback)).toEqual({
      table: SITE_FEEDBACK.table,
      fields: {
        [SITE_FEEDBACK.feedback]: 'Hi',
        [SITE_FEEDBACK.page]: 'home',
      },
    })
  })

  it('emails the owner what was sent, with its link in the Queue', () => {
    const url = 'https://airtable.com/appX/tblKm44KngUDniaDR/recZZZZZZZZZZZZZZ'
    const mail = ownerMail(card, url)
    expect(mail.subject).toBe('AISafety.com correction: AI Safety Camp')
    expect(mail.text).toContain('The deadline moved to 3 December.')
    expect(mail.text).toContain('Email: ada@example.org')
    // The email shows the Queue's link. The Airtable one stays in the
    // plain-text part, where the owner's mail tools read it.
    const queue =
      'https://aisafety.com/admin/queue/from/tblKm44KngUDniaDR/recZZZZZZZZZZZZZZ'
    expect(queueLink(url)).toBe(queue)
    expect(mail.html).toContain(`<a href="${queue}">Open in Queue</a>`)
    expect(mail.html).not.toContain('airtable.com')
    expect(mail.text).toContain(`Airtable: ${url}`)
    // from the team's forms@ address, never the owner's personal Gmail
    expect(mail.fromName).toBe('AISafety.com Forms')
  })

  it("puts the visitor's email above the page, so a screenshot can leave it out", () => {
    const mail = ownerMail(card, 'https://airtable.com/x')
    for (const body of [mail.text, mail.html]) {
      expect(body.indexOf('ada@example.org')).toBeGreaterThan(-1)
      expect(body.indexOf('ada@example.org')).toBeLessThan(body.indexOf('Page'))
    }
  })

  it('sends replies to the visitor when they gave an email', () => {
    const mail = (email?: string) =>
      ownerMail(
        parsed({ kind: 'feedback', text: 'Hi', path: '/founders', email }),
        'https://airtable.com/x'
      )
    expect(mail('ada@example.org').replyTo).toBe('ada@example.org')
    // none given: replies go to the sender, the team's forms@ address
    expect(mail()).not.toHaveProperty('replyTo')
  })

  it('names the page in the subject, not its slug', () => {
    const subject = (path: string, view?: string) =>
      ownerMail(
        parsed({ kind: 'feedback', text: 'Hi', path, ...(view && { view }) }),
        'https://airtable.com/x'
      ).subject
    expect(subject('/donation-guide')).toBe(
      'AISafety.com feedback: Donation guide'
    )
    expect(subject('/map')).toBe('AISafety.com feedback: Field map')
    expect(subject('/training', 'recurring')).toBe(
      'AISafety.com feedback: Recurring training programs'
    )
    expect(subject('/')).toBe('AISafety.com feedback: Home page')
    expect(subject('/developers')).toBe('AISafety.com feedback: Data API')
    expect(subject('/feedback')).toBe('AISafety.com feedback: General')
    expect(subject('/listing-policy')).toBe(
      'AISafety.com feedback: Listing policy'
    )
  })

  it('names the page in a correction with no listing or resource', () => {
    const mail = ownerMail(
      parsed({ kind: 'correction', text: 'Typo', path: '/founders' }),
      'https://airtable.com/x'
    )
    expect(mail.subject).toBe('AISafety.com correction: Founder toolkit')
  })

  it('fills the Contact fields by id', () => {
    const message = parsed({
      kind: 'contact',
      text: 'Hello',
      path: '/privacy',
      email: 'ada@example.org',
    })
    expect(airtableFields(message)).toEqual({
      table: SITE_CONTACT.table,
      fields: {
        [SITE_CONTACT.message]: 'Hello',
        [SITE_CONTACT.email]: 'ada@example.org',
      },
    })
  })

  it('emails the team a message with the page it was sent from', () => {
    const mail = ownerMail(
      parsed({
        kind: 'contact',
        text: 'Could you add an online group?',
        path: '/about',
        email: 'ada@example.org',
      }),
      'https://airtable.com/x'
    )
    expect(mail.subject).toBe('AISafety.com message: About')
    expect(mail.text).toContain('Someone sent a message through the site.')
    expect(mail.text).toContain('Page: https://aisafety.com/about')
    expect(mail.text).toContain('Email: ada@example.org')
    expect(mail.text).toContain('Message:\nCould you add an online group?')
    expect(mail.html).toContain('<b>Message</b>')
  })

  it('escapes what the visitor typed in the HTML email', () => {
    const mail = ownerMail(
      parsed({ ...fromCard, text: '<img src=x onerror=alert(1)>' }),
      'https://airtable.com/x'
    )
    expect(mail.html).not.toContain('<img')
    expect(mail.html).toContain('&lt;img')
  })
})
