import { describe, expect, it } from 'vitest'
import { MESSAGE_LIMIT, chatbotQuestion } from './ask-chatbot'

const document = { name: 'plan.pdf', text: 'We will run a course.' }

describe('chatbotQuestion', () => {
  it('sends short words as the message, with the document beside them', () => {
    expect(chatbotQuestion(' evals, $40k ', document)).toEqual({
      text: 'evals, $40k',
      documents: [document],
    })
    expect(chatbotQuestion('evals')).toEqual({ text: 'evals', documents: [] })
  })

  it('sends words too long for a message as a document, uncut', () => {
    const long = 'a'.repeat(MESSAGE_LIMIT + 1)
    expect(chatbotQuestion(long, document)).toEqual({
      text: '',
      documents: [{ name: 'Pasted text', text: long }, document],
    })
  })
})
