import { langKey } from '../lang.js'
import { parseTree, type Node } from 'jsonc-parser'
import { isMap, isScalar, isNode, parseDocument } from 'yaml'
import { parseTOML, type AST } from 'toml-eslint-parser'
import { Properties, PropertiesNodeType } from 'properties-file/parser'
import { parse, type Format } from '../formats.js'
import { equal, validateUnicode, type Mapping } from '../model.js'
import { encodeTomlKey, escapeProperty, literal } from '../encode.js'
import { endOfLine, indentAt, splice, addLine } from './text.js'

type Path = readonly string[]
function jsonKey(text: string, path: Path, name?: string) {
  let obj = parseTree(text)!
  for (const [depth, key] of path.entries()) {
    const fields: Node[] = obj.children!
    const i = fields.findIndex((p) => p.children![0]!.value === key)
    const field = fields[i]!
    if (depth + 1 < path.length) {
      obj = field.children![1]!
      continue
    }
    const k = field.children![0]!
    if (name !== undefined) return splice(text, k.offset, k.offset + k.length, literal(name))
    const prev = fields[i - 1],
      next = fields[i + 1]
    if (next) return splice(text, field.offset, next.offset, '')
    return splice(
      text,
      prev ? prev.offset + prev.length : field.offset,
      field.offset + field.length,
      '',
    )
  }
  throw Error('Missing JSON key')
}

function yamlKey(text: string, path: Path, name?: string) {
  let node: unknown = parseDocument(text, { uniqueKeys: false }).contents
  for (const [depth, key] of path.entries()) {
    if (!isMap(node) || !node.range) break
    const fields = node.items
    const i = fields.findIndex((p) => isScalar(p.key) && p.key.value === key)
    const pair = fields[i]!
    if (depth + 1 < path.length) {
      node = pair.value
      continue
    }
    if (!isScalar(pair.key) || !pair.key.range) break
    const [start, end] = pair.key.range
    if (name !== undefined) return splice(text, start, end, literal(name))
    if (node.flow) {
      // A flow entry like {a, b} has no value node. Never use the previous
      // value's range as the cut point: it may also be followed by a comment.
      const stop = isNode(pair.value) && pair.value.range ? pair.value.range[1] : end
      const comma = text.slice(stop).match(/^[ \t]*,[ \t]*/)?.[0]
      if (comma) return splice(text, start, stop + comma.length, '')
      const before = text.slice(node.range[0] + 1, start).match(/,[ \t]*$/)?.[0] ?? ''
      return splice(text, start - before.length, stop, '')
    }
    const stop = isNode(pair.value) && pair.value.range ? pair.value.range[1] : end
    const after = /[\r\n]/.test(text[stop - 1]!) ? stop : endOfLine(text, stop)
    const left = start - indentAt(text, start).length
    if (fields.length === 1) {
      const newline = text.slice(start, after).match(/(?:\r\n?|\n)$/)?.[0] ?? ''
      return splice(text, start, after, '{}' + newline)
    }
    return splice(text, left, after, '')
  }
  throw Error('Unsupported YAML key')
}

function propertyKey(text: string, path: Path, name?: string) {
  const starts = [0]
  for (const m of text.matchAll(/\r\n?|\n/g)) starts.push(m.index! + m[0].length)
  for (const node of new Properties(text).nodes) {
    if (node.type !== PropertiesNodeType.PROPERTY || node.key !== path[0]) continue
    const start = starts[node.startingLineNumber - 1]!
    if (name === undefined)
      return splice(text, start, starts[node.endingLineNumber] ?? text.length, '')
    if (!node.rawLines[0]!.startsWith(node.leadingWhitespace + node.escapedKey))
      throw Error('Cannot edit a continued Properties key')
    const at = start + node.leadingWhitespace.length
    const separator = node.separatorChar || node.separatorLeading || node.separatorTrailing
    return splice(
      text,
      at,
      at + node.escapedKey.length,
      escapeProperty(name, true) + (!name && !separator ? '=' : ''),
    )
  }
  throw Error('Missing Properties key')
}

function tomlKey(text: string, path: Path, name?: string) {
  const changes: { start: number; end: number; body: string }[] = []
  function visit(node: AST.TOMLKeyValue | AST.TOMLTable, base: string[]) {
    const keys = node.key.keys
    const full = base.concat(keys.map((k) => (k.type === 'TOMLBare' ? k.name : k.value)))
    if (path.every((part, i) => full[i] === part)) {
      if (name === undefined) {
        const start = node.range[0]
        changes.push({
          start: start - indentAt(text, start).length,
          end: endOfLine(text, node.range[1]),
          body: '',
        })
      } else {
        const [start, end] = keys[path.length - base.length - 1]!.range
        changes.push({ start, end, body: encodeTomlKey(name) })
      }
    } else if (node.type === 'TOMLTable') {
      for (const entry of node.body) visit(entry, full)
    }
  }
  for (const node of parseTOML(text, { tomlVersion: '1.1' }).body[0].body) visit(node, [])
  if (!changes.length) throw Error('Cannot edit inside a TOML inline table')
  for (const { start, end, body } of changes.reverse()) text = splice(text, start, end, body)
  return text
}
const editors = {
  lang: langKey,
  json: jsonKey,
  yaml: yamlKey,
  properties: propertyKey,
  toml: tomlKey,
}
function parentAt(data: Mapping, path: Path) {
  let parent = data
  for (const part of path.slice(0, -1)) {
    const next = parent.get(part)
    if (!(next instanceof Map)) return undefined
    parent = next
  }
  return parent
}
function change(source: string, format: Format, path: Path, name?: string) {
  if (!Array.isArray(path) || !path.length || path.some((k) => typeof k !== 'string'))
    throw Error('Expected a key path')
  const data = parse(source, format)
  const parent = parentAt(data, path)
  const key = path.at(-1)!
  if (!parent || !parent.has(key)) throw Error('Key does not exist')
  if (name !== undefined) {
    validateUnicode(name)
    if (name === key) return source
    if (parent.has(name)) throw Error('Key already exists')
    parent.set(name, parent.get(key)!)
  }
  parent.delete(key)
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  let output = editors[format](source.slice(bom.length), path, name)
  // An implicit table created only by the removed dotted key would disappear.
  if (
    format === 'toml' &&
    !parent.size &&
    path.length > 1 &&
    !parentAt(parse(output, format), path)
  )
    output = addLine(
      output,
      output.length,
      '[' + path.slice(0, -1).map(encodeTomlKey).join('.') + ']',
    )
  if (!equal(data, parse(output, format))) throw Error('Key edit failed verification')
  return bom + output
}
export function renameKey(source: string, format: Format, path: Path, name: string) {
  if (typeof name !== 'string') throw Error('Expected a new name')
  return change(source, format, path, name)
}
export function deleteKey(source: string, format: Format, path: Path) {
  return change(source, format, path)
}
