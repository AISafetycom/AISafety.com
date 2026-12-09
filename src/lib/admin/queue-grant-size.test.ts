import { describe, expect, it } from 'vitest'
import {
  GRANT_MAX,
  GRANT_MIN,
  GRANT_WORDS,
  grantFigure,
  grantWords,
  withGrantWords,
} from './queue-grant-size'

describe('grantFigure', () => {
  it('writes figures the way the cards do', () => {
    expect(grantFigure(400)).toBe('$400')
    expect(grantFigure(2500)).toBe('$2.5k')
    expect(grantFigure(15000)).toBe('$15k')
    expect(grantFigure(700000)).toBe('$700k')
    expect(grantFigure(1700000)).toBe('$1.7m')
    expect(grantFigure(3000000)).toBe('$3m')
  })

  it('keeps three figures at most', () => {
    expect(grantFigure(682757)).toBe('$683k')
    expect(grantFigure(999999)).toBe('$1m')
    expect(grantFigure(9080000)).toBe('$9.08m')
  })
})

describe('grantWords', () => {
  const now = { min: 400, max: 700000 }

  it('moves the top of a range', () => {
    expect(grantWords('Past grants ~$400 – $680k', now, ['max'])).toBe(
      'Past grants ~$400 – $700k'
    )
    expect(grantWords('$750k – $3m+', { min: 750000, max: 4e6 }, ['max'])).toBe(
      '$750k – $4m+'
    )
  })

  it('moves the bottom of a range, leaving the top as written', () => {
    expect(grantWords('Typically $30k – $100k/year', now, ['min'])).toBe(
      'Typically $400 – $100k/year'
    )
  })

  it('moves the figure after "up to" for the max only', () => {
    expect(grantWords('Up to $1m', { min: 0, max: 2e6 }, ['max'])).toBe(
      'Up to $2m'
    )
    expect(grantWords('Up to $1m', { min: 5000, max: 1e6 }, ['min'])).toBe(
      'Up to $1m'
    )
  })

  it('treats a lone figure as the whole range', () => {
    expect(grantWords('$10k', { min: 20000, max: 20000 }, ['min', 'max'])).toBe(
      '$20k'
    )
    expect(grantWords('$10k', { min: 10000, max: 20000 }, ['max'])).toBe(
      '$10k – $20k'
    )
  })

  it('leaves wording it cannot read alone', () => {
    expect(grantWords('Up to £1m', now, ['max'])).toBeNull()
    expect(
      grantWords('$80k/year stipend + $10k research fund', now, ['max'])
    ).toBeNull()
    expect(grantWords('From $5k', now, ['max'])).toBeNull()
    expect(grantWords('Grants of $10 million', now, ['max'])).toBeNull()
    expect(grantWords('Varies', now, ['max'])).toBeNull()
  })
})

describe('withGrantWords', () => {
  const base = {
    [GRANT_WORDS]: 'Past grants ~$400 – $680k',
    [GRANT_MIN]: 400,
    [GRANT_MAX]: 680000,
  }

  it('puts an edited max into the card wording', () => {
    expect(withGrantWords({}, { [GRANT_MAX]: '700000' }, base)).toEqual({
      [GRANT_MAX]: '700000',
      [GRANT_WORDS]: 'Past grants ~$400 – $700k',
    })
  })

  it('builds on wording already edited', () => {
    const was = { [GRANT_WORDS]: 'Past grants $400 – $680k' }
    expect(
      withGrantWords(was, { ...was, [GRANT_MAX]: '700,000' }, base)
    ).toEqual({
      [GRANT_MAX]: '700,000',
      [GRANT_WORDS]: 'Past grants $400 – $700k',
    })
  })

  it('takes the wording back with the number', () => {
    const was = {
      [GRANT_MAX]: '700000',
      [GRANT_WORDS]: 'Past grants ~$400 – $700k',
    }
    expect(
      withGrantWords(was, { [GRANT_WORDS]: was[GRANT_WORDS] }, base)
    ).toEqual({})
  })

  it('lets wording typed in the same edit stand', () => {
    const next = { [GRANT_MAX]: '700000', [GRANT_WORDS]: 'About $700k' }
    expect(withGrantWords({}, next, base)).toBe(next)
  })

  it('changes nothing when neither number moved', () => {
    const next = { Name: 'X' }
    expect(withGrantWords({}, next, base)).toBe(next)
  })

  it('leaves an emptied number and wording it cannot read alone', () => {
    expect(withGrantWords({}, { [GRANT_MAX]: '' }, base)).toEqual({
      [GRANT_MAX]: '',
    })
    expect(
      withGrantWords(
        {},
        { [GRANT_MAX]: '2000000' },
        {
          ...base,
          [GRANT_WORDS]: 'Up to £1m',
        }
      )
    ).toEqual({ [GRANT_MAX]: '2000000' })
  })
})
