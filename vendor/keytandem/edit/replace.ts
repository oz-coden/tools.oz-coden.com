import { parseTree, type Node } from 'jsonc-parser'
import { parseDocument, isMap, isScalar } from 'yaml'
import { parseTOML, type AST } from 'toml-eslint-parser'
import { Properties, PropertiesNodeType } from 'properties-file/parser'
import { parse, type Format } from '../formats.js'
import { equal, type Mapping } from '../model.js'
import { literal, encodeToml, escapeProperty } from '../encode.js'
import { langEntry, langLines } from '../lang.js'
import { yamlScalar } from './yaml.js'

interface Change {
  path: string[]
  before: string
  after: string
}
type Visit = (path: string[], start: number, end: number, encode: (value: string) => string) => void

// Visit scalar spans once per document, independently of the number of matches.
function spans(text: string, format: Format, visit: Visit) {
  if (format === 'json') {
    function walk(n: Node, path: string[]) {
      if (n.type === 'object')
        for (const pair of n.children ?? [])
          walk(pair.children![1]!, [...path, pair.children![0]!.value])
      if (n.type === 'string') visit(path, n.offset, n.offset + n.length, literal)
    }
    walk(parseTree(text)!, [])
  } else if (format === 'yaml') {
    function walk(n: unknown, path: string[]) {
      if (isMap(n))
        for (const pair of n.items)
          if (isScalar(pair.key)) walk(pair.value, [...path, String(pair.key.value)])
      if (isScalar(n) && typeof n.value === 'string' && n.range) {
        const [start, end] = n.range
        visit(path, start, end, (v) => yamlScalar(v, n.type, text.slice(start, end)))
      }
    }
    walk(parseDocument(text, { uniqueKeys: false }).contents, [])
  } else if (format === 'toml') {
    function field(node: AST.TOMLKeyValue, base: string[]) {
      const keys = node.key.keys.map((k) => (k.type === 'TOMLBare' ? k.name : k.value))
      const value = node.value
      if (value.type === 'TOMLValue' && value.kind === 'string')
        visit([...base, ...keys], value.range[0], value.range[1], encodeToml)
    }
    for (const node of parseTOML(text, { tomlVersion: '1.1' }).body[0].body) {
      if (node.type === 'TOMLTable')
        for (const entry of node.body) field(entry, node.resolvedKey as string[])
      else field(node, [])
    }
  } else if (format === 'lang') {
    for (const n of langLines(text)) visit([n.key], n.start, n.end, (v) => langEntry(n.key, v))
  } else {
    const starts = [0]
    for (const m of text.matchAll(/\r\n?|\n/g)) starts.push(m.index! + m[0].length)
    for (const n of new Properties(text).nodes) {
      if (n.type !== PropertiesNodeType.PROPERTY) continue
      const sep = n.separatorLeading + (n.separatorChar ?? '') + n.separatorTrailing
      const prefix = n.leadingWhitespace + n.escapedKey + sep
      const end = starts[n.endingLineNumber - 1]! + n.rawLines.at(-1)!.length
      visit([n.key], starts[n.startingLineNumber - 1]! + prefix.length, end, (v) => {
        if (!n.rawLines[0]!.startsWith(prefix))
          throw Error('Cannot edit a continued Properties key')
        return (sep ? '' : '=') + escapeProperty(v)
      })
    }
  }
}

export function replaceValues(
  source: string,
  format: Format,
  find: string,
  replacement: string,
  regex = false,
) {
  if (!find) throw Error('Expected a non-empty search pattern')
  const pattern = regex ? new RegExp(find, 'gu') : undefined
  const expected = parse(source, format)
  const changes = new Map<string, Change>()
  function walk(map: Mapping, path: string[]) {
    for (const [key, value] of map) {
      const next = [...path, key]
      if (value instanceof Map) walk(value, next)
      if (typeof value !== 'string') continue
      const after = pattern
        ? value.replace(pattern, replacement)
        : value.replaceAll(find, () => replacement)
      if (after === value) continue
      changes.set(JSON.stringify(next), { path: next, before: value, after })
      map.set(key, after)
    }
  }
  walk(expected, [])
  if (!changes.size) return { text: source, changes: [] }
  const bom = source.startsWith('\ufeff') ? '\ufeff' : ''
  const text = source.slice(bom.length)
  let output = bom,
    offset = 0,
    applied = 0
  spans(text, format, (path, start, end, encode) => {
    const change = changes.get(JSON.stringify(path))
    if (!change) return
    if (start < offset) throw Error('Overlapping replacements')
    output += text.slice(offset, start) + encode(change.after)
    offset = end
    applied++
  })
  output += text.slice(offset)
  if (applied !== changes.size || !equal(expected, parse(output, format)))
    throw Error('Cannot safely replace all matches in this document')
  return { text: output, changes: [...changes.values()] }
}
