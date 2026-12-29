import { printf } from './placeholders.js'
import type { Value } from './model.js'

const codes = /§[0-9a-fk-orx]/gi
function numericParts(text: string) {
  const plain = text
    .replace(printf, ' ')
    .replace(/\{[a-zA-Z_][a-zA-Z_0-9]*\}/g, ' ')
    .replace(codes, ' ')
    .replace(/[０-９．，－＋]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replaceAll('−', '-')
  const numbers = plain.match(/[+-]?(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?/g) ?? []
  return numbers
    .map((n) =>
      n
        .replaceAll(',', '')
        .replace(/^\+/, '')
        .replace(/^(-?)0+(?=\d)/, '$1')
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, ''),
    )
    .sort()
    .join('|')
}
export function inspectText(a: string, b: string) {
  const formatting = (s: string) => s.match(codes)?.join('').toLowerCase() ?? ''
  const lines = (s: string) => s.match(/\r\n?|\n/g)?.length ?? 0
  return {
    numbers: numericParts(a) !== numericParts(b),
    formatCodes: formatting(a) !== formatting(b),
    lineBreaks: lines(a) !== lines(b),
  }
}

export type TranslationState = 'translated' | 'untranslated' | 'review'
export function translationState(
  reference: Value | undefined,
  target: Value | undefined,
  needsReview: boolean,
): TranslationState | undefined {
  if (typeof reference !== 'string') return
  if (target === undefined || (typeof target === 'string' && !target.trim())) return 'untranslated'
  return needsReview || typeof target !== 'string' ? 'review' : 'translated'
}
export function translationProgress(states: Iterable<TranslationState | undefined>) {
  const counts = { translated: 0, untranslated: 0, review: 0, total: 0 }
  for (const state of states)
    if (state) {
      counts[state]++
      counts.total++
    }
  return counts
}
