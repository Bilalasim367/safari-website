/**
 * Some imported product copy contains the word "nan" where the spreadsheet cell
 * was empty ("best suited for nan wear during nan occasions"). Remove the
 * broken phrase, or the whole sentence when no known phrase matches.
 */
export function cleanProductText<T extends string | null | undefined>(text: T): T {
  if (!text || !/\bnan\b/i.test(text)) return text

  const cleaned = text
    .replace(/,?\s*best suited for nan wear during nan occasions/gi, '')
    .replace(/\bfor nan wear during /gi, 'for ')
    .replace(/ wear during nan occasions/gi, ' wear')
    .replace(/ shines brightest during nan and is /gi, ' is ')

  return cleaned
    .split(/(?<=[.!?])(\s+)/)
    .filter((part) => !/\bnan\b/i.test(part))
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .trim() as T
}
