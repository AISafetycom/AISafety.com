import { afterEach, describe, expect, it, vi } from 'vitest'
import { openFeedbackForm } from '@/lib/feedback-form'
import { openSuggestForm } from './open-suggest-form'

vi.mock('@/lib/feedback-form', () => ({ openFeedbackForm: vi.fn() }))

const trigger = {} as HTMLElement

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('openSuggestForm', () => {
  it('opens a correction, feedback or a message by the button', () => {
    const open = vi.fn()
    vi.stubGlobal('window', { open })
    for (const kind of ['correction', 'feedback', 'contact']) {
      openSuggestForm(kind, trigger)
      expect(openFeedbackForm).toHaveBeenLastCalledWith({
        kind,
        entry: 'chatbot',
        trigger,
      })
    }
    expect(open).not.toHaveBeenCalled()
  })

  it('opens the suggestion form in a new tab for a listing', () => {
    const open = vi.fn()
    vi.stubGlobal('window', { open })
    openSuggestForm('event', trigger)
    openSuggestForm(undefined, trigger)
    expect(open.mock.calls.map(call => call[0])).toEqual([
      '/suggest?page=events',
      '/suggest',
    ])
    expect(openFeedbackForm).not.toHaveBeenCalled()
  })
})
