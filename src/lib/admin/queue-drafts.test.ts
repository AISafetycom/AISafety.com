import { describe, expect, it } from 'vitest'
import {
  boxSaid,
  draftBoxOf,
  isOwnGmail,
  savedLine,
  whoseGmail,
} from './queue-drafts'

describe('whose Gmail a draft is in', () => {
  it('is Rob’s only when the Mac marked it so', () => {
    expect(draftBoxOf({ draft: 'r1', mailbox: 'rob' })).toBe('rob')
    expect(draftBoxOf({ draft: 'r1', mailbox: 'bryce' })).toBe('bryce')
    expect(draftBoxOf({ draft: 'r1' })).toBe('bryce')
    expect(draftBoxOf(null)).toBe('bryce')
  })

  it('is "your" Gmail for the person it belongs to', () => {
    expect(whoseGmail('rob', 'Rob Grayson')).toBe('your Gmail')
    expect(whoseGmail('rob', 'Bryce Robertson')).toBe('Rob’s Gmail')
    expect(whoseGmail('bryce', 'Bryce Robertson')).toBe('your Gmail')
    expect(whoseGmail('bryce', 'Rob Grayson')).toBe('Bryce’s Gmail')
  })

  it('names the mailbox when it is not known who is looking', () => {
    expect(whoseGmail('rob', null)).toBe('Rob’s Gmail')
    expect(whoseGmail('bryce', '')).toBe('Bryce’s Gmail')
    expect(isOwnGmail('rob', 'Roberta Demo')).toBe(false)
  })
})

describe('the agent’s answer', () => {
  it('says whose Gmail it went to, or leaves what was known', () => {
    expect(boxSaid("Draft saved in Rob's Gmail for a@b.org", 'bryce')).toBe(
      'rob'
    )
    expect(boxSaid('Draft saved in Gmail for a@b.org', 'rob')).toBe('bryce')
    expect(boxSaid('Draft already saved in Gmail', 'rob')).toBe('rob')
    expect(boxSaid('', 'bryce')).toBe('bryce')
  })

  it('reads as the owner’s own', () => {
    expect(savedLine('Draft saved in Gmail for a@b.org')).toBe(
      'Draft saved in your Gmail for a@b.org'
    )
    expect(savedLine("Draft saved in Rob's Gmail for a@b.org")).toBe(
      "Draft saved in Rob's Gmail for a@b.org"
    )
  })
})
