import { describe, expect, it } from 'vitest'
import { notSentNote, withUnsent } from './queue-chat-unsent'

describe('withUnsent', () => {
  it('fills an empty box with the message', () => {
    expect(withUnsent('', ['Is that right?'])).toBe('Is that right?')
  })

  it('puts the messages above what was typed since, oldest first', () => {
    expect(withUnsent('and one more', ['first', 'second'])).toBe(
      'first\n\nsecond\n\nand one more'
    )
  })

  it('leaves out blank pieces', () => {
    expect(withUnsent('  \n', ['first', ''])).toBe('first')
  })

  it('keeps the box as it is with nothing to put back', () => {
    expect(withUnsent('typed', [])).toBe('typed')
  })
})

describe('notSentNote', () => {
  it('says why and what to do', () => {
    expect(notSentNote('Airtable read failed: fetch failed')).toBe(
      'Not sent (Airtable read failed: fetch failed). Your message is back in the box: press Enter to send it again.'
    )
  })

  it('drops a full stop at the end of the reason', () => {
    expect(notSentNote('The Mac agent did not answer.')).toBe(
      'Not sent (The Mac agent did not answer). Your message is back in the box: press Enter to send it again.'
    )
  })

  it('works without a reason', () => {
    expect(notSentNote('  ')).toBe(
      'Not sent. Your message is back in the box: press Enter to send it again.'
    )
  })
})
