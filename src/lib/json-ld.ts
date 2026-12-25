/**
 * Serialize structured data for an inline <script> tag.
 *
 * JSON.stringify leaves `<` untouched, so a value containing `</script>` would
 * close the tag and run as HTML. Escaping it keeps the JSON identical.
 */
export function jsonLdHtml(data: unknown): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') }
}
