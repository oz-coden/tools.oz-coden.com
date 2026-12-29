import { parseTOML, type AST } from 'toml-eslint-parser'
import type { Scalar } from '../model.js'
import { splice, addLine, endOfLine, indentAt } from './text.js'

import { encodeToml, encodeTomlKey } from '../encode.js'

function startsWith(path: readonly string[], prefix: readonly (string | number)[]) {
  return prefix.every((key, i) => key === path[i])
}

export function toml(text: string, path: readonly string[], value: Scalar) {
  if (value === null) throw new Error('TOML has no null value')
  const doc = parseTOML(text, { tomlVersion: '1.1' })
  let depth = 0
  let offset = 0
  let indent = ''
  for (const node of doc.body[0].body) {
    let entries: AST.TOMLKeyValue[]
    if (node.type === 'TOMLTable') {
      if (!startsWith(path, node.resolvedKey) || node.resolvedKey.length <= depth) continue
      depth = node.resolvedKey.length
      entries = node.body
    } else {
      if (depth > 0) continue
      entries = [node]
    }
    offset = endOfLine(text, node.range[1])
    const last = entries.at(-1)
    indent = last ? indentAt(text, last.range[0]) : ''
    const relative = path.slice(depth)
    for (const entry of entries) {
      const keys = entry.key.keys.map((k) => (k.type === 'TOMLBare' ? k.name : k.value))
      if (!startsWith(relative, keys)) continue
      const n = entry.value
      if (n.type !== 'TOMLValue') throw new Error('Cannot edit inside a TOML inline table or array')
      let replacement = encodeToml(value)
      if (
        n.kind === 'string' &&
        n.style === 'literal' &&
        typeof value === 'string' &&
        !/['\x00-\x1f\x7f]/.test(value)
      ) {
        replacement = "'" + value + "'"
      }
      if (
        n.kind === 'float' &&
        typeof value === 'number' &&
        Number.isInteger(value) &&
        !Object.is(value, -0)
      )
        replacement += '.0'
      if (
        n.kind === 'integer' &&
        typeof value === 'number' &&
        (!Number.isInteger(value) || Object.is(value, -0))
      )
        throw new Error('Expected a TOML integer')
      return splice(text, n.range[0], n.range[1], replacement)
    }
  }
  // Root and implicit tables use dotted keys relative to the closest explicit header.
  const key = path.slice(depth).map(encodeTomlKey).join('.')
  return addLine(text, offset, indent + key + ' = ' + encodeToml(value))
}
