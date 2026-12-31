import { suggestFormUrl } from '@/lib/assistant/constants'
import { openFeedbackForm } from '@/lib/feedback-form'

/** Opens the form behind one of the bot's [[suggest:…]] buttons. A correction,
 *  feedback or a message to the team opens the site's form by the button. The
 *  suggestion form is a page of its own, so it opens in a new tab and the chat
 *  stays where it is. Shared by the chatbot, the admin playground and the
 *  admin's chat log. */
export function openSuggestForm(
  type: string | undefined,
  trigger: HTMLElement
): void {
  if (type === 'correction' || type === 'feedback' || type === 'contact') {
    openFeedbackForm({ kind: type, entry: 'chatbot', trigger })
    return
  }
  window.open(suggestFormUrl(type), '_blank', 'noopener')
}
