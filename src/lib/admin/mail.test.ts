import { describe, expect, it, vi } from 'vitest'
import {
  approvedMail,
  chatbotKeyAlertMail,
  newsletterApprovalMail,
  requestMail,
  sendAdminMail,
  signupAlertMail,
} from './mail'

describe('requestMail', () => {
  it('names the person, the time and the approval link in both bodies', () => {
    const m = requestMail({
      email: 'someone@example.com',
      name: 'Some One',
      at: '2026-09-04T16:30:00.000Z',
      count: 2,
      adminUrl: 'https://aisafety.com/admin/users',
    })
    expect(m.subject).toBe('Admin access requested by Some One')
    for (const body of [m.text, m.html]) {
      expect(body).toContain('someone@example.com')
      expect(body).toContain('4 September 2026')
      expect(body).toContain('try number 2')
      expect(body).toContain('https://aisafety.com/admin/users')
    }
  })

  it('falls back to the email when Google sent no name and escapes HTML', () => {
    const m = requestMail({
      email: 'a<b@example.com',
      name: null,
      at: '2026-09-04T16:30:00.000Z',
      count: 1,
      adminUrl: 'https://aisafety.com/admin/users',
    })
    expect(m.subject).toBe('Admin access requested by a<b@example.com')
    expect(m.html).toContain('a&lt;b@example.com')
    expect(m.text).toContain('first try')
  })
})

describe('approvedMail', () => {
  it('gives the sign-in link, greeting by first name, without listing tabs', () => {
    const m = approvedMail({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      loginUrl: 'https://aisafety.com/admin/login',
    })
    expect(m.text).toContain('Hi Ada,')
    expect(m.text).not.toContain('Tabs you can open')
    expect(m.text).not.toContain('Bryce')
    expect(m.html).toContain('https://aisafety.com/admin/login')
  })
})

describe('sendAdminMail', () => {
  const mail = approvedMail({
    email: 'x@example.com',
    name: null,
    loginUrl: 'https://aisafety.com/admin/login',
  })

  it('does nothing without configuration and never throws', async () => {
    delete process.env.ADMIN_MAIL_SCRIPT_URL
    delete process.env.ADMIN_MAIL_SECRET
    expect(await sendAdminMail('approved', 'x@example.com', mail)).toBe(false)
  })

  it('posts kind, recipient and the shared secret to the script', async () => {
    process.env.ADMIN_MAIL_SCRIPT_URL = 'https://script.example/exec'
    process.env.ADMIN_MAIL_SECRET = 'shared-secret'
    let seen: { url: string; init: RequestInit } | null = null
    const fakeFetch = (async (
      url: string | URL | Request,
      init?: RequestInit
    ) => {
      seen = { url: String(url), init: init ?? {} }
      return new Response('{"ok":true,"emailed":true}', { status: 200 })
    }) as typeof fetch
    const ok = await sendAdminMail('approved', 'x@example.com', mail, fakeFetch)
    expect(ok).toBe(true)
    expect(seen!.url).toBe('https://script.example/exec')
    const body = JSON.parse(String(seen!.init.body)) as Record<string, unknown>
    expect(body).toMatchObject({
      secret: 'shared-secret',
      kind: 'approved',
      to: 'x@example.com',
      subject: mail.subject,
    })
    // no name given: the script sends as "AISafety.com Admin"
    expect(body.name).toBeUndefined()
  })

  it('passes the sender name and the reply address on to the script', async () => {
    process.env.ADMIN_MAIL_SCRIPT_URL = 'https://script.example/exec'
    process.env.ADMIN_MAIL_SECRET = 'shared-secret'
    let sent: Record<string, unknown> | undefined
    const fakeFetch = (async (
      _url: string | URL | Request,
      init?: RequestInit
    ) => {
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>
      return new Response('{"ok":true,"emailed":true}', { status: 200 })
    }) as typeof fetch
    const ok = await sendAdminMail(
      'team',
      '',
      {
        subject: 's',
        text: 't',
        html: '<p>t</p>',
        fromName: 'AISafety.com Forms',
        replyTo: 'visitor@example.org',
      },
      fakeFetch
    )
    expect(ok).toBe(true)
    expect(sent).toMatchObject({
      kind: 'team',
      name: 'AISafety.com Forms',
      replyTo: 'visitor@example.org',
    })
  })

  it('reports false when the script refuses or fails to send', async () => {
    process.env.ADMIN_MAIL_SCRIPT_URL = 'https://script.example/exec'
    process.env.ADMIN_MAIL_SECRET = 'shared-secret'
    const refusing = (async () =>
      new Response('{"ok":false,"error":"unauthorized"}', {
        status: 200,
      })) as typeof fetch
    expect(
      await sendAdminMail('request', 'o@example.com', mail, refusing)
    ).toBe(false)
    const notSent = (async () =>
      new Response('{"ok":true,"emailed":false}', {
        status: 200,
      })) as typeof fetch
    expect(await sendAdminMail('request', 'o@example.com', mail, notSent)).toBe(
      false
    )
    delete process.env.ADMIN_MAIL_SCRIPT_URL
    delete process.env.ADMIN_MAIL_SECRET
  })

  it('logs a failed send with the subject as a plain value, not a format string', async () => {
    process.env.ADMIN_MAIL_SCRIPT_URL = 'https://script.example/exec'
    process.env.ADMIN_MAIL_SECRET = 'shared-secret'
    const odd = requestMail({
      email: 'someone@example.com',
      name: 'Some %d One',
      at: '2026-09-04T16:30:00.000Z',
      count: 1,
      adminUrl: 'https://aisafety.com/admin/users',
    })
    const failing = (async () => {
      throw new Error('network down')
    }) as typeof fetch
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(
        await sendAdminMail('request', 'o@example.com', odd, failing)
      ).toBe(false)
      expect(warn).toHaveBeenCalledTimes(1)
      const [format, ...args] = warn.mock.calls[0]
      expect(String(format)).not.toContain('Some %d One')
      expect(args[0]).toBe('Admin access requested by Some %d One')
      expect(args[1]).toBe('request')
      expect(args[2]).toBeInstanceOf(Error)
    } finally {
      warn.mockRestore()
      delete process.env.ADMIN_MAIL_SCRIPT_URL
      delete process.env.ADMIN_MAIL_SECRET
    }
  })
})

describe('newsletterApprovalMail', () => {
  const base = {
    name: 'Events · Week 41, 2026 · wave 2/4',
    listId: '6',
    listName: 'AISafety.com Events',
    wave: 2,
    waves: 4,
    expected: 986,
    approver: 'plex',
    sendAt: '2026-10-09T14:10:00.000Z',
    campaignId: '212',
    held: false,
    maybe: false,
    override: null,
    adminUrl: 'https://aisafety.com/admin/newsletter',
  }

  it('says what, which wave, how many, when (UTC), who, and where to stop it', () => {
    const m = newsletterApprovalMail(base)
    expect(m.subject).toBe(
      'Newsletter approved: Events · Week 41, 2026 · wave 2/4 (986 people)'
    )
    expect(m.text).toBe(
      [
        '“Events · Week 41, 2026 · wave 2/4” was approved by plex and is scheduled to send.',
        '',
        'Wave: 2 of 4',
        'To: 986 people on AISafety.com Events (list 6)',
        'Sends: 9 October 2026, 14:10 UTC',
        'Approved by: plex',
        'Campaign: 212',
        '',
        'To cancel it before it sends, or pause or stop it while it’s sending: https://aisafety.com/admin/newsletter',
        '',
        'This email was sent by the admin itself, about an approval of a real newsletter list.',
      ].join('\n')
    )
    expect(m.html).toContain('<li><strong>Approved by:</strong> plex</li>')
  })

  it('covers a whole-list send, a held one, an early wave and an unclear approval, escaping HTML', () => {
    const whole = newsletterApprovalMail({
      ...base,
      name: 'Events · Week 41, 2026',
      wave: null,
      waves: null,
      expected: 3,
    })
    expect(whole.text).toContain('Wave: none – the whole list')
    expect(whole.subject).toContain('(3 people)')
    const held = newsletterApprovalMail({ ...base, held: true })
    expect(held.text).toContain(
      'ActiveCampaign is holding it for its own review'
    )
    expect(held.text).toContain('Sends: once ActiveCampaign approves it')
    const early = newsletterApprovalMail({
      ...base,
      override: 'Deadline <Friday>',
    })
    expect(early.text).toContain(
      'Sent before its wave was due, because: Deadline <Friday>'
    )
    expect(early.html).toContain('Deadline &lt;Friday&gt;')
    const maybe = newsletterApprovalMail({
      ...base,
      maybe: true,
      campaignId: null,
      expected: null,
    })
    expect(maybe.subject).toBe(
      'Newsletter: “Events · Week 41, 2026 · wave 2/4” may have been scheduled – check'
    )
    expect(maybe.text).toContain('Campaign: unknown')
    expect(maybe.text).toContain('an unknown number of people')
    expect(maybe.text).toContain('Check Recent sends, and cancel it there')
  })
})

describe('signupAlertMail', () => {
  it('says what happened, what it may mean, and where to look, in both bodies', () => {
    const m = signupAlertMail({
      day: '2026-10-08',
      alertAfter: 100,
      cap: 1000,
      analyticsUrl: 'https://aisafety.com/admin/analytics?tab=newsletters',
    })
    expect(m.subject).toBe('Newsletter signups passed 100 today')
    for (const body of [m.text, m.html]) {
      expect(body).toContain('More than 100 signups')
      expect(body).toContain('8 October 2026, UTC')
      expect(body).toContain('the site’s newsletter signup boxes')
      expect(body).toContain('Above 1,000 signups in a day')
      expect(body).toContain(
        'https://aisafety.com/admin/analytics?tab=newsletters'
      )
      expect(body).toContain('at most once a day')
    }
  })
})

describe('chatbotKeyAlertMail', () => {
  const base = {
    message:
      'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.',
    since: '2026-12-08T03:10:00.000Z',
    fails: 2,
    model: 'claude-opus-5-5',
  }

  it('says what happened, the likely cause, Anthropic’s own words and where to fix it', () => {
    const m = chatbotKeyAlertMail({ ...base, problem: 'limit' })
    expect(m.subject).toBe('Chatbot down: spending limit or credit')
    for (const body of [m.text, m.html]) {
      expect(body).toContain('on 2 checks since 8 December 2026')
      expect(body).toContain('Visitors who use the chatbot get an error')
      expect(body).toContain('monthly spending limit')
      expect(body).toContain('You have reached your specified API usage limits')
      expect(body).toContain(
        'https://platform.claude.com/spending/spend-limits'
      )
      expect(body).toContain('https://platform.claude.com/settings/billing')
      expect(body).toContain('once per outage')
    }
    expect(m.text).toContain(
      'Raise the spending limit: https://platform.claude.com/spending/spend-limits'
    )
  })

  it('has a subject, a cause and a next step for every problem', () => {
    const subjects = new Set<string>()
    for (const problem of [
      'limit',
      'billing',
      'tier-cap',
      'rate-limit',
      'key',
      'model',
      'other',
    ] as const) {
      const m = chatbotKeyAlertMail({ ...base, problem })
      expect(m.subject.startsWith('Chatbot down: ')).toBe(true)
      subjects.add(m.subject)
      // A page to open, or a sentence saying what it needs instead.
      expect(m.text).toMatch(/https:\/\/platform\.claude\.com\/|This needs /)
    }
    expect(subjects.size).toBe(7)
    expect(chatbotKeyAlertMail({ ...base, problem: 'model' }).text).toContain(
      '(claude-opus-5-5)'
    )
    expect(chatbotKeyAlertMail({ ...base, problem: 'key' }).text).toContain(
      'ANTHROPIC_API_KEY setting on Vercel'
    )
  })

  it('escapes what came back and leaves the line out when nothing did', () => {
    const m = chatbotKeyAlertMail({
      ...base,
      problem: 'other',
      message: '<b>no</b> & no',
    })
    expect(m.html).toContain('&lt;b&gt;no&lt;/b&gt; &amp; no')
    expect(m.html).not.toContain('<b>no</b>')
    const quiet = chatbotKeyAlertMail({
      ...base,
      problem: 'other',
      message: '',
    })
    expect(quiet.text).not.toContain('What came back')
  })
})
