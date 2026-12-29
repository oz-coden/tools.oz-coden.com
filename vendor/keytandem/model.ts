export type Scalar = string | boolean | number | null
export type Value = Scalar | Mapping | Value[]
export type Mapping = Map<string, Value>

// Reject unpaired UTF-16 code units before a UTF-8 writer can replace them.
export function validateUnicode(text: string) {
  if (/[\uD800-\uDFFF]/u.test(text)) throw new Error('Invalid Unicode sequence')
}

export function scalar(value: unknown): Scalar {
  if (typeof value === 'string') validateUnicode(value)
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value))
  )
    return value
  throw new Error('Unsupported scalar or unsafe number')
}

export function put(map: Mapping, key: string, value: Value, location: string) {
  validateUnicode(key)
  if (map.has(key)) throw new Error('Duplicate key at ' + location)
  map.set(key, value)
}

export function kind(value: Value) {
  if (typeof value === 'string') validateUnicode(value)
  if (value === null) return 'null'
  if (value instanceof Map) return 'mapping'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

export function equal(a: Value, b: Value): boolean {
  if (a instanceof Map && b instanceof Map) {
    return a.size === b.size && [...a].every(([k, v]) => b.has(k) && equal(v, b.get(k)!))
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => equal(v, b[i]!))
  }
  return Object.is(a, b)
}

// Normalize decimal spellings without rounding them through Number first.
function decimal(text: string) {
  const [mantissa, exponent = '0'] = text.replaceAll('_', '').toLowerCase().split('e')
  const [whole, fraction = ''] = mantissa!.replace(/^[+-]/, '').split('.')
  const digits = (whole + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  let end = digits.length
  while (digits[end - 1] === '0') end--
  const significant = digits.slice(0, end)
  return (
    significant + 'e' + (Number(exponent) - fraction.length + digits.length - significant.length)
  )
}

export function checkedScalar(value: unknown, raw?: string) {
  const result = scalar(value)
  if (
    typeof result === 'number' &&
    raw &&
    !/^[+-]?0[xob]/i.test(raw) &&
    decimal(raw) !== decimal(String(result))
  )
    throw new Error('Decimal precision would be lost')
  return result
}

/** Show a path without confusing a literal dot or numeric key with a nested key. */
export function formatPath(path: readonly string[]) {
  return path
    .map((p, i) =>
      /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(p) ? (i ? '.' : '') + p : '[' + JSON.stringify(p) + ']',
    )
    .join('')
}
