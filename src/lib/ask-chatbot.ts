// Opens the chatbot (mounted once in LayoutShell) with a question already
// sent, from anywhere on a page: the "Describe your project" box on /funding.
// It sends a window event, so the page doesn't have to hold the chatbot. The
// chatbot tells the model such a question came from that box (fromProjectBox),
// so a second box needs a mark of its own.

import {
  MAX_ATTACHMENT_CHARS,
  type Attachment,
} from '@/lib/assistant/attachments'

export interface ChatbotQuestion {
  text: string
  documents: Attachment[]
}

export const ASK_CHATBOT_EVENT = 'aisafety:ask-chatbot'

/** The most a chat message can hold. */
export const MESSAGE_LIMIT = 4000

/** The most a box that asks the chatbot takes: words past MESSAGE_LIMIT go
 *  along as a document, and that is a document's limit. */
export const QUESTION_LIMIT = MAX_ATTACHMENT_CHARS

/** The question as the chatbot gets it: text too long for a message, such as a
 *  pasted proposal, goes as a document instead of being cut. */
export function chatbotQuestion(
  text: string,
  document?: Attachment
): ChatbotQuestion {
  const words = text.trim()
  const documents = document ? [document] : []
  return words.length > MESSAGE_LIMIT
    ? {
        text: '',
        documents: [{ name: 'Pasted text', text: words }, ...documents],
      }
    : { text: words, documents }
}

export function askChatbot(question: ChatbotQuestion): void {
  window.dispatchEvent(
    new CustomEvent<ChatbotQuestion>(ASK_CHATBOT_EVENT, { detail: question })
  )
}
