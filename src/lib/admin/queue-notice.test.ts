import { describe, expect, it } from 'vitest'
import {
  firstCategory,
  needsNotice,
  noticeGiven,
  noticeHold,
  noticeAhead,
  noticeBox,
  noticeLabel,
  noticeStep,
  noticeUnsent,
  noticeOf,
  noticeWithdrawn,
} from './queue-notice'

const AT = '2026-12-10T08:00:00.000Z'

describe('noticeOf', () => {
  it('reads the block the site and the Mac write', () => {
    const n = noticeOf({
      at: AT,
      by: 'Bryce',
      to: 'info@example.org',
      drafted_at: '2026-12-10T08:05:00Z',
      sent_at: '2026-12-10T09:00:00Z',
      publish_on: '2026-12-17T09:00:00Z',
      replied: {
        at: '2026-12-11T10:00:00Z',
        from: 'a@example.org',
        text: 'Hi',
      },
    })
    expect(n?.to).toBe('info@example.org')
    expect(n?.sentAt).toBe('2026-12-10T09:00:00Z')
    expect(n?.publishOn).toBe('2026-12-17T09:00:00Z')
    expect(n?.replied).toEqual({
      at: '2026-12-11T10:00:00Z',
      from: 'a@example.org',
      text: 'Hi',
    })
    expect(n?.none).toBe(false)
  })

  it('is null for no block, a malformed one, or one withdrawn by Undo', () => {
    expect(noticeOf(undefined)).toBeNull()
    expect(noticeOf('notice')).toBeNull()
    expect(noticeOf([])).toBeNull()
    expect(noticeOf({ at: AT, withdrawn: AT })).toBeNull()
  })
})

describe('needsNotice', () => {
  const add = { type: 'Add', page: '/map', notice: null }

  it('holds a /map addition whose first Category is Governance', () => {
    expect(needsNotice(add, ['Governance', 'Strategy'], AT)).toBe(true)
    expect(needsNotice(add, 'Governance', AT)).toBe(true)
  })

  it('leaves every other addition alone', () => {
    expect(needsNotice(add, ['Strategy', 'Governance'], AT)).toBe(false)
    expect(needsNotice(add, [], AT)).toBe(false)
    expect(needsNotice(add, undefined, AT)).toBe(false)
    expect(needsNotice({ ...add, page: '/funding' }, ['Governance'], AT)).toBe(
      false
    )
    expect(needsNotice({ ...add, type: 'Change' }, ['Governance'], AT)).toBe(
      false
    )
  })

  it('publishes at once once they answered, no notice was needed, or the week is over', () => {
    const replied = noticeOf({ at: AT, sent_at: AT, replied: { at: AT } })
    const skipped = noticeOf({ at: AT, skipped: 'they asked themselves' })
    const over = noticeOf({
      at: AT,
      sent_at: AT,
      publish_on: '2026-12-10T07:00:00Z',
    })
    for (const notice of [replied, skipped, over]) {
      expect(noticeGiven(notice, AT)).toBe(true)
      expect(needsNotice({ ...add, notice }, ['Governance'], AT)).toBe(false)
    }
  })

  it('holds again while the notice is unsent or its week is still running', () => {
    const drafted = noticeOf({ at: AT, to: 'a@b.org', drafted_at: AT })
    const none = noticeOf({ at: AT, none: 'no public email address found' })
    const running = noticeOf({
      at: AT,
      sent_at: AT,
      publish_on: '2026-12-17T08:00:00Z',
    })
    for (const notice of [drafted, none, running]) {
      expect(needsNotice({ ...add, notice }, ['Governance'], AT)).toBe(true)
    }
  })
})

describe('firstCategory', () => {
  it('reads the multi-select or a bare string', () => {
    expect(firstCategory(['Governance'])).toBe('Governance')
    expect(firstCategory('Advocacy')).toBe('Advocacy')
    expect(firstCategory(null)).toBeNull()
  })
})

describe('noticeHold', () => {
  it('starts a fresh hold', () => {
    expect(noticeHold(undefined, AT, 'Bryce')).toEqual({ at: AT, by: 'Bryce' })
    expect(noticeHold(undefined, AT, null)).toEqual({ at: AT })
  })

  it('keeps what the Mac wrote while the notice is under way', () => {
    const prev = { at: '2026-12-09T08:00:00Z', to: 'a@b.org', draft: 'r-1' }
    expect(noticeHold(prev, AT, 'Rob')).toEqual({ ...prev, at: AT, by: 'Rob' })
  })

  it('starts the week from the press when there was no address', () => {
    const prev = {
      at: '2026-12-09T08:00:00Z',
      none: 'no public email address found',
    }
    const next = noticeHold(prev, AT, 'Bryce')
    expect(next.manual_at).toBe(AT)
    expect(next.publish_on).toBe('2026-12-17T08:00:00.000Z')
    // pressed again after an Undo: the day they were given stays
    const again = noticeHold(next, '2026-12-12T08:00:00Z', 'Bryce')
    expect(again.publish_on).toBe('2026-12-17T08:00:00.000Z')
  })

  it('passes an unsent draft of a withdrawn notice on for deletion', () => {
    const prev = {
      at: AT,
      draft: 'r-1',
      mailbox: 'rob',
      old_drafts: [{ id: 'r-0', mailbox: 'bryce' }, 'junk'],
      withdrawn: AT,
    }
    expect(noticeHold(prev, AT, null)).toEqual({
      at: AT,
      old_drafts: [
        { id: 'r-1', mailbox: 'rob' },
        { id: 'r-0', mailbox: 'bryce' },
      ],
    })
    const sent = { at: AT, draft: 'r-1', sent_at: AT, withdrawn: AT }
    expect(noticeHold(sent, AT, null)).toEqual({ at: AT })
    const cleaned = { at: AT, draft: 'r-1', withdrawn: AT, cleaned: AT }
    expect(noticeHold(cleaned, AT, null)).toEqual({ at: AT })
  })
})

describe('noticeWithdrawn', () => {
  it('marks a block whose notice is not out yet, keeping what it holds', () => {
    expect(noticeWithdrawn({ at: AT, draft: 'r-1' }, AT)).toEqual({
      at: AT,
      draft: 'r-1',
      withdrawn: AT,
    })
    expect(noticeWithdrawn(undefined, AT)).toBeNull()
  })

  it('leaves a notice that is out as it is', () => {
    expect(
      noticeWithdrawn({ at: AT, draft: 'r-1', sent_at: AT }, AT)
    ).toBeNull()
    expect(noticeWithdrawn({ at: AT, none: 'x', manual_at: AT }, AT)).toBeNull()
  })
})

describe('noticeLabel', () => {
  it('says where the hold stands', () => {
    expect(noticeLabel(noticeOf({ at: AT })!)).toBe(
      'Not live: email being drafted'
    )
    expect(noticeLabel(noticeOf({ at: AT, drafted_at: AT })!)).toBe(
      'Not live: Bryce hasn’t sent the email'
    )
    expect(
      noticeLabel(
        noticeOf({ at: AT, drafted_at: AT, mailbox: 'rob' })!,
        'Rob Grayson'
      )
    ).toBe('Not live: email unsent in your Gmail')
    expect(
      noticeLabel(
        noticeOf({ at: AT, sent_at: AT, publish_on: '2026-12-17T09:00:00Z' })!
      )
    ).toBe('Goes live 17 December unless they object')
  })
})

describe('noticeUnsent', () => {
  it('is true until the email is out', () => {
    expect(noticeUnsent(noticeOf({ at: AT })!)).toBe(true)
    expect(noticeUnsent(noticeOf({ at: AT, drafted_at: AT })!)).toBe(true)
    expect(
      noticeUnsent(
        noticeOf({ at: AT, sent_at: AT, publish_on: '2026-12-17T09:00:00Z' })!
      )
    ).toBe(false)
  })
})

describe('noticeBox', () => {
  it('says it is not live, and who sends the email', () => {
    expect(noticeBox(noticeOf({ at: AT })!).head).toBe('Not live yet')
    expect(
      noticeBox(
        noticeOf({
          at: AT,
          to: 'info@org.example',
          drafted_at: AT,
          mailbox: 'rob',
        })!,
        'Bryce'
      )
    ).toEqual({
      head: 'Not live yet',
      text: 'Rob needs to send the email to info@org.example. It goes live a week later.',
    })
  })

  it('tells whoever has the draft to send it', () => {
    const n = noticeOf({ at: AT, drafted_at: AT, mailbox: 'rob' })!
    expect(noticeBox(n, 'Rob Grayson').text).toBe(
      'Send the email to them, in your Gmail drafts. It goes live a week later.'
    )
    expect(noticeStep(n, 'Rob Grayson')).toBe('Email unsent in your Gmail')
    expect(noticeStep(n, 'Bryce')).toBe('Rob hasn’t sent the email')
  })

  it('names the day once the email is out', () => {
    expect(
      noticeBox(
        noticeOf({ at: AT, sent_at: AT, publish_on: '2026-12-17T09:00:00Z' })!
      ).head
    ).toBe('Goes live 17 December')
  })
})

describe('noticeAhead', () => {
  it('puts the week on the button before it is pressed', () => {
    expect(noticeAhead(null).button).toBe('Publish in a week')
    expect(noticeAhead(noticeOf({ at: AT, none: AT })).text).toContain(
      'Send them the notice first'
    )
  })

  it('keeps the day they were given', () => {
    expect(
      noticeAhead(
        noticeOf({ at: AT, sent_at: AT, publish_on: '2026-12-17T09:00:00Z' })
      ).button
    ).toBe('Publish 17 December')
  })
})
