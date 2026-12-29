import { parseTree, type Node } from 'jsonc-parser'
import { parseDocument, isMap, isScalar, stringify } from 'yaml'
import { parseTOML } from 'toml-eslint-parser'
import { parse, type Format } from '../formats.js'
import { equal, type Mapping, type Value, formatPath } from '../model.js'
import { serialize, json, tomlInline } from '../convert.js'
import { encodeTomlKey, literal } from '../encode.js'
import { propertyBlock } from './properties.js'
import { indentAt, eol, endOfLine } from './text.js'

export type Fill = 'empty' | 'copy'

function filled(value: Value, mode: Fill): Value {
  if (mode === 'copy') return value
  if (mode !== 'empty') throw Error('Unknown fill mode')
  if (value instanceof Map) return new Map(Array.from(value, ([key, v]) => [key, filled(v, mode)]))
  if (Array.isArray(value)) return value.map((v) => filled(v, mode))
  return typeof value === 'string' ? '' : value
}

export function createTranslation(reference: Mapping, format: Format, mode: Fill = 'empty') {
  return serialize(filled(reference, mode) as Mapping, format)
}

// Each group contains only new children of one existing mapping.
type Group = { path: string[]; entries: Mapping }
type Insert = { at: number; content: string; depth: number }
function additions(reference: Mapping, target: Mapping, mode: Fill) {
  const groups: Group[] = []
  function walk(a: Mapping, b: Mapping, path: string[]) {
    const entries: Mapping = new Map()
    for (const [key, v] of a) {
      const current = b.get(key)
      if (current === undefined) {
        const next = filled(v, mode)
        entries.set(key, next)
        b.set(key, next)
      } else if (v instanceof Map && current instanceof Map) walk(v, current, [...path, key])
    }
    if (entries.size) groups.push({ path, entries })
  }
  walk(reference, target, [])
  return groups
}

function jsonInserts(text: string, groups: Group[]): Insert[] {
  const maps = new Map<string, Node>()
  function index(n: Node, path: string[]) {
    if (n.type !== 'object') return
    maps.set(JSON.stringify(path), n)
    for (const field of n.children ?? [])
      index(field.children![1]!, [...path, field.children![0]!.value])
  }
  index(parseTree(text)!, [])
  const nl = eol(text)
  return groups.map(({ path, entries }) => {
    const n = maps.get(JSON.stringify(path))!
    const first = n.children?.[0],
      last = n.children?.at(-1)
    const indent = first ? indentAt(text, first.offset) : indentAt(text, n.offset) + '  '
    const gap = /[\r\n]/.test(text.slice(n.offset, n.offset + n.length)) ? nl + indent : ' '
    const parts = Array.from(
      entries,
      ([k, v]) => literal(k) + ': ' + json(v, indent, gap === ' ').replaceAll('\n', nl),
    )
    const content = (last ? ',' + gap : gap === ' ' ? '' : gap) + parts.join(',' + gap)
    return { at: last ? last.offset + last.length : n.offset + 1, content, depth: path.length }
  })
}

function lines(text: string, at: number, body: string, depth = 0): Insert {
  const nl = eol(text)
  const lead = at > 0 && !/[\r\n]/.test(text[at - 1]!) ? nl : ''
  const tail = at < text.length || /[\r\n]$/.test(text) ? nl : ''
  return { at, content: lead + body + tail, depth }
}

function yamlInserts(text: string, groups: Group[]): Insert[] {
  const doc = parseDocument(text, { uniqueKeys: false })
  const maps = new Map<string, { start: number; end: number; flow: boolean; empty: boolean }>()
  function index(n: unknown, path: string[]) {
    if (!isMap(n) || !n.range) return
    maps.set(JSON.stringify(path), {
      start: n.range[0],
      end: n.range[1],
      flow: !!n.flow,
      empty: !n.items.length,
    })
    for (const p of n.items) if (isScalar(p.key)) index(p.value, [...path, String(p.key.value)])
  }
  index(doc.contents, [])
  const nl = eol(text)
  return groups.map(({ path, entries }) => {
    const { start, end, flow, empty } = maps.get(JSON.stringify(path))!
    const body = stringify(entries, {
      lineWidth: 0,
      defaultStringType: 'QUOTE_DOUBLE',
      collectionStyle: flow ? 'flow' : 'block',
    }).trimEnd()
    if (flow) {
      const old = text.slice(start + 1, end - 1).trimEnd()
      if (/[\r\n]/.test(text.slice(start, end)))
        throw Error('Cannot extend a multiline YAML flow mapping')
      return {
        at: start + 1 + old.length,
        depth: path.length,
        content: (empty ? '' : old.endsWith(',') ? ' ' : ', ') + body.slice(1, -1).trim(),
      }
    }
    const indent = indentAt(text, start)
    return lines(text, end, indent + body.replaceAll('\n', nl + indent), path.length)
  })
}

function tomlInserts(text: string, groups: Group[]): Insert[] {
  const tables = new Map<string, number>([['[]', 0]])
  for (const item of parseTOML(text, { tomlVersion: '1.1' }).body[0].body) {
    tables.set(
      JSON.stringify(item.type === 'TOMLTable' ? item.resolvedKey : []),
      endOfLine(text, item.range[1]),
    )
  }
  const output = new Map<number, string[]>()
  for (const { path, entries } of groups) {
    let depth = path.length
    while (!tables.has(JSON.stringify(path.slice(0, depth)))) depth--
    const at = tables.get(JSON.stringify(path.slice(0, depth)))!
    const block = output.get(at) ?? []
    function emit(keys: string[], v: Value) {
      if (v instanceof Map && v.size) {
        for (const [k, child] of v) emit([...keys, k], child)
      } else
        block.push(keys.slice(depth).map(encodeTomlKey).join('.') + ' = ' + tomlInline(v, keys))
    }
    for (const [k, v] of entries) emit([...path, k], v)
    output.set(at, block)
  }
  return Array.from(output, ([at, block]) => lines(text, at, block.join(eol(text))))
}

/** Fill only absent keys. Preserve the target text outside insertions and verify the whole result. */
export function syncMissing(
  reference: Mapping,
  source: string,
  format: Format,
  mode: Fill = 'empty',
): string {
  const target = parse(source, format)
  const groups = additions(reference, target, mode)
  if (!groups.length) return source
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const text = source.slice(bom.length)
  let inserts: Insert[]
  if (format === 'json') inserts = jsonInserts(text, groups)
  else if (format === 'yaml') inserts = yamlInserts(text, groups)
  else if (format === 'toml') inserts = tomlInserts(text, groups)
  else {
    const group = groups[0]!
    if (groups.length !== 1 || group.path.length)
      throw Error(format + ' requires flat string values at ' + formatPath(group.path))
    const block = serialize(group.entries, format).slice(0, -1).replaceAll('\n', eol(text))
    inserts = [lines(text, text.length, format === 'lang' ? block : propertyBlock(text, block))]
  }
  // A nested YAML block may end exactly where its parent ends.
  inserts.sort((a, b) => a.at - b.at || b.depth - a.depth)
  let start = 0,
    output = bom
  for (const { at, content } of inserts) {
    output += text.slice(start, at) + content
    start = at
  }
  output += text.slice(start)
  if (!equal(target, parse(output, format))) throw Error('Bulk insertion failed verification')
  return output
}
