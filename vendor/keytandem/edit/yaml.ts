import { isMap, isScalar, parseDocument } from 'yaml'
import type { Scalar } from '../model.js'
import { addLine, indentAt, eol, splice } from './text.js'
import { literal } from '../encode.js'

function encode(value: Scalar, style?: string) {
  if (typeof value !== 'string') return literal(value)
  if (style === 'QUOTE_SINGLE' && !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(value))
    return "'" + value.replaceAll("'", "''") + "'"
  // Only reuse a plain spelling when it still parses as the exact same string.
  if (style !== 'QUOTE_DOUBLE' && /^[\p{L}_][\p{L}\p{N}._ -]*$/u.test(value)) {
    const probe = parseDocument(value)
    if (!probe.errors.length && isScalar(probe.contents) && probe.contents.value === value)
      return value
  }
  return literal(value)
}

export function yaml(text: string, path: readonly string[], value: Scalar) {
  let node: unknown = parseDocument(text, { uniqueKeys: false }).contents
  let step = '  '
  for (const [i, key] of path.entries()) {
    if (!isMap(node) || !node.range) throw new Error('Unsupported YAML parent')
    const child: unknown = node.get(key, true)
    if (child !== undefined) {
      if (isMap(child) && child.range) {
        const width = indentAt(text, child.range[0]).length - indentAt(text, node.range[0]).length
        if (width > 0) step = ' '.repeat(width)
      }
      node = child
      continue
    }
    const [start, end] = node.range
    const keys = path.slice(i).map((k) => encode(k))
    if (node.flow) {
      const body = text.slice(start + 1, end - 1)
      if (/[\r\n]/.test(body)) throw new Error('Cannot extend a multiline YAML flow mapping')
      let entry = encode(value)
      for (let j = keys.length - 1; j >= 0; j--) {
        entry = keys[j] + ': ' + entry
        if (j) entry = '{' + entry + '}'
      }
      const pos = start + 1 + body.trimEnd().length
      const separator = !node.items.length ? '' : body.trimEnd().endsWith(',') ? ' ' : ', '
      return splice(text, pos, pos, separator + entry)
    }
    const indent = indentAt(text, start)
    const insert =
      keys.map((k, j) => indent + step.repeat(j) + k + ':').join(eol(text)) + ' ' + encode(value)
    return addLine(text, end, insert)
  }
  if (!isScalar(node) || !node.range) throw new Error('Unsupported YAML value')
  const [start, end] = node.range
  return splice(text, start, end, yamlScalar(value, node.type, text.slice(start, end)))
}

export function yamlScalar(value: Scalar, style: string | undefined, block: string) {
  if (style === 'BLOCK_LITERAL' || style === 'BLOCK_FOLDED') {
    // The block header may itself contain a comment. Retain it and the last newline.
    const comment = block.split(/\r?\n/, 1)[0]!.match(/[ \t]+#.*$/)?.[0] ?? ''
    const last = block.match(/(?:\r?\n)+$/)?.[0] ?? ''
    return literal(value) + comment + last
  }
  return encode(value, style)
}
