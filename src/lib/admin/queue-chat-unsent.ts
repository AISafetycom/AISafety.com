// A Fable chat message that never reached the Mac (or the team's chat
// server) goes back into the item's box, so it can't be lost. Before 10 Dec
// 2026 it stayed on the page only, with an error under it, and was gone for
// good once Bryce moved to another item and back (on CeSIA: "I started a
// chat in Fable chat and then went to a different listing and then went
// back, and it appears that that Fable chat disappeared").

/** The box with messages that did not go put back above what is in it now,
 *  oldest first, a blank line between each. */
export function withUnsent(box: string, unsent: string[]): string {
  return [...unsent, box].filter(s => s.trim() !== '').join('\n\n')
}

/** The line under the box once a message has been put back. */
export function notSentNote(why: string): string {
  const reason = why.trim().replace(/[.\s]+$/, '')
  return `Not sent${reason ? ` (${reason})` : ''}. Your message is back in the box: press Enter to send it again.`
}
