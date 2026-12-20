import type Anthropic from '@anthropic-ai/sdk'

/**
 * Join every text block in a Claude response.
 *
 * Newer models (Claude 5.x) can return other block types — e.g. a `thinking`
 * block — *before* the text, so reading only `content[0]` can silently return
 * nothing. Always collect the text blocks instead.
 */
export function responseText(message: Anthropic.Message, fallback = ''): string {
  const text = message.content
    .filter((c): c is Anthropic.TextBlock => c.type === 'text')
    .map((c) => c.text)
    .join('')
  return text || fallback
}
