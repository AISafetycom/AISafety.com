// What the site's correction and feedback form (FeedbackPopover) works out from
// where it was opened: the page's Resource choice, and the selected text as it
// goes into the form.

// The corrections form's "Resource" choice for each resource page. A page
// with no choice of its own (Jobs) leaves the field for the visitor.
const RESOURCE_BY_PATH: Record<string, string> = {
  '/training': 'Training programs',
  '/events': 'Events',
  '/map': 'Field map',
  '/communities': 'Communities',
  '/self-study': 'Self-study',
  '/funding': 'Funding',
  '/media-channels': 'Media channels',
  '/advisors': 'Advisors',
  '/founders': 'Founder toolkit',
}

/** The corrections form's Resource choice for a page, or undefined for a
 *  page that has none (Jobs, the homepage). Training's recurring programs
 *  (?view=recurring) are a choice of their own. */
export function resourceForPath(
  path: string,
  view?: string | null
): string | undefined {
  if (path === '/training' && view === 'recurring') {
    return 'Recurring training programs'
  }
  return RESOURCE_BY_PATH[path]
}

/** Longest quote put into the form, so it stays a quote. */
export const MAX_QUOTE_LENGTH = 500

/** The selected text as it goes into the form: on one line, and cut at a
 *  word boundary when it is very long. */
export function quoteForForm(selected: string): string {
  const text = selected.replace(/\s+/g, ' ').trim()
  if (text.length <= MAX_QUOTE_LENGTH) return text
  const cut = text.slice(0, MAX_QUOTE_LENGTH)
  const lastSpace = cut.lastIndexOf(' ')
  return lastSpace > 0 ? cut.slice(0, lastSpace) : cut
}
