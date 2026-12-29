import { put, type Mapping, type Scalar } from './model.js'
import { addLine, splice } from './edit/text.js'

// Legacy key=value files use literal backslashes and only the first equals sign is structural.
export function* langLines(text: string) {
  let line = 0
  for (const match of text.matchAll(/([^\r\n]*)(\r\n?|\n|$)/g)) {
    line++
    const raw = match[1]!,
      start = match.index!
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue
    const separator = raw.indexOf('=')
    if (separator < 1 || !raw.slice(0, separator).trim())
      throw Error('Invalid LANG entry at line ' + line)
    yield {
      key: raw.slice(0, separator),
      value: raw.slice(separator + 1),
      start,
      at: start + separator,
      end: start + raw.length,
      next: start + match[0].length,
      line,
    }
  }
}
export function lang(text: string, locations?: import('./formats.js').Locations) {
  const result: Mapping = new Map()
  for (const { key, value, line, at, end } of langLines(text)) {
    put(result, key, value, 'line ' + line)
    locations?.string(result, key, at + 1, end)
  }
  return result
}
function keyText(key: string) {
  if (
    !key.trim() ||
    key.trimStart().startsWith('#') ||
    /[=\r\n]/.test(key) ||
    key.startsWith('\uFEFF')
  )
    throw Error('Invalid LANG key')
  return key
}
export function langEntry(key: string, value: unknown) {
  if (typeof value !== 'string' || /[\r\n]/.test(value))
    throw Error('LANG requires flat single-line string values')
  return keyText(key) + '=' + value
}
export function editLang(text: string, path: readonly string[], value: Scalar) {
  if (path.length !== 1) throw Error('LANG requires flat keys')
  const body = langEntry(path[0]!, value)
  for (const n of langLines(text)) if (n.key === path[0]) return splice(text, n.start, n.end, body)
  return addLine(text, text.length, body)
}
export function langKey(text: string, path: readonly string[], name?: string) {
  for (const n of langLines(text))
    if (n.key === path[0])
      return name === undefined
        ? splice(text, n.start, n.next, '')
        : splice(text, n.start, n.at, keyText(name))
  throw Error('Missing LANG key')
}
