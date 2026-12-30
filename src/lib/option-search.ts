/** Lowercase, without accents, and with the curly apostrophe phones type made
 *  straight: "São Tomé" and "sao tome" compare equal. */
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase()

/**
 * The options a filter's search box keeps for what the visitor typed: those
 * that contain it, or that have another name (`aliases`) containing it.
 */
export function searchOptions(
  options: string[],
  query: string,
  aliases: Record<string, string[]> = {}
): string[] {
  const needle = fold(query.trim())
  if (!needle) return options
  return options.filter(option =>
    [option, ...(aliases[option] ?? [])].some(name =>
      fold(name).includes(needle)
    )
  )
}
