import { lang } from './lang.js'
import { parseTree, type Node, type ParseError } from 'jsonc-parser'
import { isMap, isSeq, isScalar, parseDocument, LineCounter } from 'yaml'
import { Properties, PropertiesNodeType } from 'properties-file/parser'
import { parseTOML, ParseError as TomlError, type AST } from 'toml-eslint-parser'
import { put, checkedScalar, validateUnicode, type Mapping, type Value } from './model.js'

export interface Locations {
  root(text: string, root: Node): void
  string(parent: Mapping, key: string, start: number, end: number): void
}
function json(text: string, locations?: Locations): Value {
  const errors: ParseError[] = []
  const root = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false })
  function position(offset: number) {
    const lines = text.slice(0, offset).split(/\r\n?|\n/)
    return lines.length + ':' + (lines.at(-1)!.length + 1)
  }
  if (!root || errors.length) throw new Error('Invalid JSON at ' + position(errors[0]?.offset ?? 0))
  if (root.type === 'object') locations?.root(text, root)
  function visit(n: Node): Value {
    if (n.type === 'array') return (n.children ?? []).map(visit)
    if (n.type !== 'object')
      return checkedScalar(n.value, text.slice(n.offset, n.offset + n.length))
    const map: Mapping = new Map()
    for (const entry of n.children ?? []) {
      const [key, value] = entry.children!
      if (map.has(key!.value)) throw new Error('Duplicate JSON key at ' + position(entry.offset))
      validateUnicode(key!.value)
      map.set(key!.value, visit(value!))
      if (value!.type === 'string')
        locations?.string(map, key!.value, value!.offset, value!.offset + value!.length)
    }
    return map
  }
  return visit(root)
}

function yaml(text: string): Value {
  const lines = new LineCounter()
  const doc = parseDocument(text, { lineCounter: lines, prettyErrors: false, uniqueKeys: false })
  function position(offset: number) {
    const { line, col } = lines.linePos(offset)
    return line + ':' + col
  }
  const issue = doc.errors[0] ?? doc.warnings[0]
  if (issue) throw new Error('YAML ' + issue.code + ' at ' + position(issue.pos[0]))
  function visit(n: unknown): Value {
    if (n == null) return null
    if (isScalar(n)) return checkedScalar(n.value, n.source)
    if (isSeq(n)) {
      if (n.tag && n.tag !== 'tag:yaml.org,2002:seq')
        throw new Error('Unsupported YAML sequence tag')
      return n.items.map(visit)
    }
    if (!isMap(n)) throw new Error('Unsupported YAML alias or node')
    // YAMLSet is also a YAMLMap. Treating it as one erases the collection type.
    if (n.tag && n.tag !== 'tag:yaml.org,2002:map') throw new Error('Unsupported YAML mapping tag')
    const map: Mapping = new Map()
    for (const { key, value } of n.items) {
      if (!isScalar(key) || typeof key.value !== 'string')
        throw new Error('Expected a YAML string key')
      put(map, key.value, visit(value), position(key.range?.[0] ?? 0))
    }
    return map
  }
  return visit(doc.contents)
}

function properties(text: string): Mapping {
  let doc: Properties
  try {
    doc = new Properties(text)
  } catch {
    throw new Error('Invalid Properties input or escape sequence')
  }
  const map: Mapping = new Map()
  for (const n of doc.nodes) {
    if (n.type === PropertiesNodeType.PROPERTY)
      put(map, n.key, checkedScalar(n.value), 'line ' + n.startingLineNumber)
  }
  return map
}

function toml(text: string): Mapping {
  let doc: AST.TOMLProgram
  try {
    doc = parseTOML(text, { tomlVersion: '1.1' })
  } catch (e) {
    if (e instanceof TomlError)
      throw new Error('Invalid TOML at ' + e.lineNumber + ':' + (e.column + 1))
    throw new Error('Invalid TOML input')
  }
  function table(root: Mapping, path: (string | number)[]) {
    let current = root
    for (const key of path) {
      if (typeof key !== 'string') throw new Error('TOML array tables are unsupported')
      if (!current.has(key)) current.set(key, new Map())
      const next = current.get(key)
      if (!(next instanceof Map)) throw new Error('Conflicting TOML path')
      current = next
    }
    return current
  }
  function read(value: AST.TOMLContentNode): Value {
    if (value.type === 'TOMLArray') return value.elements.map(read)
    if (value.type === 'TOMLInlineTable') {
      const map: Mapping = new Map()
      for (const entry of value.body) insert(map, entry)
      return map
    }
    if (value.value instanceof Date) throw new Error('TOML dates and times are unsupported')
    const raw = text.slice(...value.range)
    if (value.kind === 'integer' && value.value === 0 && raw === '-0') return -0
    return checkedScalar(value.value, raw)
  }
  function insert(root: Mapping, entry: AST.TOMLKeyValue) {
    const path = entry.key.keys.map((k) => (k.type === 'TOMLBare' ? k.name : k.value))
    const key = path.pop()!
    put(table(root, path), key, read(entry.value), 'line ' + entry.loc.start.line)
  }
  const root: Mapping = new Map()
  for (const entry of doc.body[0].body) {
    if (entry.type === 'TOMLKeyValue') insert(root, entry)
    else {
      const target = table(root, entry.resolvedKey)
      for (const item of entry.body) insert(target, item)
    }
  }
  return root
}

const readers = { json, yaml, toml, properties, lang }
export type Format = keyof typeof readers

export const formats = Object.freeze(Object.keys(readers) as Format[])
export const extensions = Object.freeze([...formats, 'yml'])

/** Resolve the extension of a base name without using platform file APIs. */
export function formatForName(name: string): Format | undefined {
  const dot = name.lastIndexOf('.')
  if (dot < 1) return
  const ext = name.slice(dot + 1).toLowerCase()
  if (ext === 'yml') return 'yaml'
  return formats.find((f) => f === ext)
}

export function parse(text: string, format: Format): Mapping {
  return readDocument(text, format)
}

export function readDocument(text: string, format: Format, locations?: Locations): Mapping {
  validateUnicode(text)
  if (!Object.hasOwn(readers, format)) throw new Error('Unknown input format')
  const value = readers[format](text.replace(/^\uFEFF/, ''), locations)
  if (!(value instanceof Map)) throw new Error('Expected a mapping at the document root')
  return value
}
