import { TranslationMemory, type Glossary, type Term } from './vocabulary.js'
import { inspectText } from './translation.js'
import { comparePlaceholders } from './placeholders.js'
import { equal, kind, type Mapping, type Value } from './model.js'

export const presets = {
  translation: {
    missing: 'error',
    extra: 'info',
    type: 'warn',
    changed: 'off',
    empty: 'warn',
    identical: 'off',
    placeholders: 'warn',
    numbers: 'warn',
    formatCodes: 'warn',
    lineBreaks: 'warn',
    inconsistent: 'warn',
    glossary: 'warn',
  },
  config: {
    missing: 'error',
    extra: 'info',
    type: 'warn',
    changed: 'info',
    empty: 'off',
    identical: 'off',
    placeholders: 'off',
    numbers: 'off',
    formatCodes: 'off',
    lineBreaks: 'off',
    inconsistent: 'off',
    glossary: 'off',
  },
} as const
export type Preset = keyof typeof presets
export type Rule = keyof typeof presets.translation
export const levels = ['error', 'warn', 'info', 'off'] as const
export type Level = (typeof levels)[number]
export type Rules = Record<Rule, Level>
export interface Diagnostic {
  path: string[]
  rule: Rule | 'unchecked'
  level: Exclude<Level, 'off'>
}
export interface Row {
  path: string[]
  left: Value | undefined
  right: Value | undefined
}

// Group common siblings first. Reversing the reference must not move rows.
export function align(left: Mapping, right: Mapping): Row[] {
  const rows: Row[] = []
  function walk(a: Mapping, b: Mapping, path: string[]) {
    const common: string[] = [],
      single: string[] = []
    for (const k of a.keys()) (b.has(k) ? common : single).push(k)
    for (const k of b.keys()) if (!a.has(k)) single.push(k)
    for (const key of common.concat(single)) {
      const x = a.get(key),
        y = b.get(key),
        next = [...path, key]
      if (
        (x instanceof Map || y instanceof Map) &&
        (x === undefined || x instanceof Map) &&
        (y === undefined || y instanceof Map)
      ) {
        if (x?.size || y?.size) {
          walk(x ?? new Map(), y ?? new Map(), next)
          continue
        }
      }
      rows.push({ path: next, left: x, right: y })
    }
  }
  walk(left, right, [])
  return rows
}

type Reference = 'left' | 'right'

// Callers that only need diagnostics can skip expensive disabled comparisons.
function evaluate(
  row: Row,
  rules: Rules,
  reference: Reference,
  findings: Diagnostic[],
  matches?: Rule[],
  memory?: TranslationMemory,
  glossary?: Glossary,
  missingTerms?: Term[],
) {
  const a = row[reference],
    b = row[reference === 'left' ? 'right' : 'left']
  function report(rule: Rule): undefined {
    matches?.push(rule)
    const level = rules[rule]
    if (level !== 'off') findings.push({ path: row.path, rule, level })
  }
  if (a === undefined) return report('extra')
  if (b === undefined) return report('missing')
  if (kind(a) !== kind(b)) return report('type')
  if ((matches || rules.changed !== 'off') && !equal(a, b)) report('changed')
  if (typeof a !== 'string' || typeof b !== 'string') return
  if (!b.trim()) return report('empty')
  if (memory?.reference === reference && memory.inconsistent(row)) report('inconsistent')
  if (glossary && (matches || rules.glossary !== 'off')) {
    const missing = glossary.missing(a, b)
    if (missing.length) {
      report('glossary')
      if (missingTerms) for (const term of missing) missingTerms.push(term)
    }
  }
  if (a === b) report('identical')
  else if (
    matches ||
    rules.numbers !== 'off' ||
    rules.formatCodes !== 'off' ||
    rules.lineBreaks !== 'off'
  ) {
    const result = inspectText(a, b)
    if (result.numbers) report('numbers')
    if (result.formatCodes) report('formatCodes')
    if (result.lineBreaks) report('lineBreaks')
  }
  if (!matches && rules.placeholders === 'off') return
  const diff = comparePlaceholders(a, b)
  if (diff === null) {
    if (rules.placeholders !== 'off')
      findings.push({ path: row.path, rule: 'unchecked', level: 'info' })
  } else if (diff) {
    report('placeholders')
    return diff
  }
}

/** Report matching conditions even when their diagnostic severity is off. */
export function inspectRow(
  row: Row,
  rules: Rules = presets.translation,
  reference: Reference = 'left',
  memory?: TranslationMemory,
  glossary?: Glossary,
) {
  const matches: Rule[] = []
  const findings: Diagnostic[] = []
  const missingTerms: Term[] = []
  const placeholders = evaluate(
    row,
    rules,
    reference,
    findings,
    matches,
    memory,
    glossary,
    missingTerms,
  )
  return { matches, findings, placeholders, missingTerms }
}

export function check(
  rows: readonly Row[],
  rules: Rules = presets.translation,
  reference: Reference = 'left',
  glossary?: Glossary,
): Diagnostic[] {
  const result: Diagnostic[] = []
  const memory = rules.inconsistent === 'off' ? undefined : new TranslationMemory(rows, reference)
  for (const row of rows) evaluate(row, rules, reference, result, undefined, memory, glossary)
  return result
}
