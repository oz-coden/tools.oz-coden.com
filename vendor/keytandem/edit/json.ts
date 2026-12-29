import { parseTree, type Node } from 'jsonc-parser'
import type { Scalar } from '../model.js'
import { splice, indentAt, eol } from './text.js'
import { literal } from '../encode.js'

function end(n: Node) {
  return n.offset + n.length
}

export function insertionStyle(text: string, node: Node) {
  const entries = node.children ?? []
  const last = entries.at(-1)
  const first = entries[0]
  const inside = text.slice(node.offset + 1, end(node) - 1)
  const multiline = /[\r\n]/.test(inside)
  const base = indentAt(text, node.offset)
  const indent = first ? indentAt(text, first.offset) : base + '  '
  const step = indent.slice(base.length) || '  '
  const nl = eol(inside || text)
  const colon = last ? text.slice(end(last.children![0]!), last.children![1]!.offset) : ': '
  const gap = multiline ? nl + indent : colon === ':' ? '' : ' '
  return {
    multiline,
    indent,
    step,
    nl,
    colon,
    gap,
    at: last ? end(last) : node.offset + 1,
    prefix: last ? ',' + gap : multiline ? gap : '',
  }
}

export function json(text: string, path: readonly string[], value: Scalar) {
  let node = parseTree(text)!
  for (const [i, key] of path.entries()) {
    const entries: Node[] = node.children ?? []
    const field = entries.find((p) => p.children![0]!.value === key)
    if (field) {
      node = field.children![1]!
      continue
    }
    const { multiline, indent, step, nl, colon, at, prefix } = insertionStyle(text, node)
    let encoded = literal(value)
    for (let j = path.length - 1; j > i; j--) {
      const padding = indent + step.repeat(j - i - 1)
      const child = literal(path[j]!) + colon + encoded
      encoded = multiline
        ? '{' + nl + padding + step + child + nl + padding + '}'
        : '{' + child + '}'
    }
    return splice(text, at, at, prefix + literal(key) + colon + encoded)
  }
  return splice(text, node.offset, end(node), literal(value))
}
