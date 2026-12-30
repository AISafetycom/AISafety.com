import { describe, expect, it } from 'vitest'
import { inTurn, turnsDone } from './queue-in-turn'

const tick = () => new Promise<void>(done => setTimeout(done, 0))

describe('writes on one item', () => {
  it('go one at a time, and what waits for them goes last', async () => {
    const said: string[] = []
    let finish = () => {}
    const first = inTurn('a', async () => {
      said.push('first starts')
      await new Promise<void>(done => (finish = done))
      said.push('first ends')
    })
    const second = inTurn('a', async () => said.push('second'))
    const decision = turnsDone('a').then(() => said.push('decision'))
    await inTurn('b', async () => said.push('another item'))
    await tick()
    expect(said).toEqual(['first starts', 'another item'])
    finish()
    await Promise.all([first, second, decision])
    expect(said.slice(2)).toEqual(['first ends', 'second', 'decision'])
  })

  it('a failure reaches its caller and holds nothing up', async () => {
    const bad = inTurn('c', async () => {
      throw new Error('no')
    })
    const next = inTurn('c', async () => 'fine')
    await expect(bad).rejects.toThrow('no')
    await expect(next).resolves.toBe('fine')
    await turnsDone('c')
  })
})
