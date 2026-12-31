// What a <Dropdown> lists and a <Select> shows for its choices. Pure, so
// it can be tested without a browser.

export interface DropdownOption {
  /** What picking it passes back. Unique in its list. */
  value: string
  /** Its text. Left out, the value is shown. */
  label?: string
  /** A 16px icon before the text, from /images/icons/. */
  icon?: string
  /** A second, quieter line under the text. */
  detail?: string
  /** A listing's logo before the text (<ListingLogo>): its image, or null for
   *  its initials. Left out, the row has none. */
  logo?: string | null
}

export const optionLabel = (option: DropdownOption) =>
  option.label ?? option.value

/** The options whose text contains what's typed, ignoring case. All of them
 *  for an empty box. */
export function filterOptions(
  options: readonly DropdownOption[],
  typed: string
): readonly DropdownOption[] {
  const q = typed.trim().toLowerCase()
  if (!q) return options
  return options.filter(o => optionLabel(o).toLowerCase().includes(q))
}

/** The next option after `from` that starts with this letter, going round to
 *  the top, or -1. Typing a letter in an open list goes there, as in a
 *  browser's own select menu. */
export function nextStartingWith(
  options: readonly DropdownOption[],
  letter: string,
  from: number
): number {
  for (let step = 1; step <= options.length; step++) {
    const i = (from + step) % options.length
    if (optionLabel(options[i]).toLowerCase().startsWith(letter.toLowerCase()))
      return i
  }
  return -1
}

/** The text in a select menu for what's picked: the first choice, and how
 *  many more there are ("Events +2"), as on the filter pills. Empty when
 *  nothing is picked. */
export function selectionText(
  options: readonly DropdownOption[],
  selected: readonly string[]
): string {
  const picked = options.filter(o => selected.includes(o.value))
  if (picked.length === 0) return ''
  const first = optionLabel(picked[0])
  return picked.length === 1 ? first : `${first} +${picked.length - 1}`
}
