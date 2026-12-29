import { langEntry } from './lang.js'
import { stringify } from 'yaml'
import { parse, type Format } from './formats.js'
import { equal, type Mapping, type Value } from './model.js'
import { literal, encodeToml, encodeTomlKey, escapeProperty } from './encode.js'

type Path = (string | number)[]
function fail(path: Path, reason: string): never {
  throw new Error(reason + ' at ' + JSON.stringify(path))
}

export function json(value: Value, indent = '', compact = false): string {
  if (value instanceof Map || Array.isArray(value)) {
    const child = compact ? '' : indent + '  '
    const [open, close, lines] =
      value instanceof Map
        ? ([
            '{',
            '}',
            Array.from(value, ([k, v]) => literal(k) + ': ' + json(v, child, compact)),
          ] as const)
        : (['[', ']', value.map((v) => json(v, child, compact))] as const)
    if (!lines.length) return open + close
    if (compact) return open + lines.join(', ') + close
    return open + '\n' + child + lines.join(',\n' + child) + '\n' + indent + close
  }
  return literal(value)
}

function properties(data: Mapping): string {
  let output = ''
  for (const [key, value] of data) {
    if (typeof value !== 'string') fail([key], 'Properties requires flat string values')
    output += escapeProperty(key, true) + '=' + escapeProperty(value) + '\n'
  }
  return output
}

export function tomlInline(value: Value, path: Path): string {
  if (value === null) fail(path, 'TOML cannot represent null')
  if (value instanceof Map) {
    return (
      '{' +
      Array.from(value, ([k, v]) => encodeTomlKey(k) + ' = ' + tomlInline(v, [...path, k])).join(
        ', ',
      ) +
      '}'
    )
  }
  if (Array.isArray(value))
    return '[' + value.map((v, i) => tomlInline(v, [...path, i])).join(', ') + ']'
  return encodeToml(value)
}

function toml(data: Mapping): string {
  const sections: string[] = []
  function table(map: Mapping, path: string[]) {
    const lines = path.length ? ['[' + path.map(encodeTomlKey).join('.') + ']'] : []
    for (const [key, v] of map)
      if (!(v instanceof Map)) {
        lines.push(encodeTomlKey(key) + ' = ' + tomlInline(v, [...path, key]))
      }
    if (lines.length) sections.push(lines.join('\n'))
    for (const [k, v] of map) if (v instanceof Map) table(v, [...path, k])
  }
  table(data, [])
  return sections.length ? sections.join('\n\n') + '\n' : ''
}

/** Convert a single document. Comments and layout stay with the original format. */
export function convert(source: string, from: Format, to: Format): string {
  const data = parse(source, from)
  return from === to ? source : serialize(data, to)
}

export function serialize(data: Mapping, to: Format): string {
  let output: string
  switch (to) {
    case 'json':
      output = json(data) + '\n'
      break
    case 'yaml':
      output = stringify(data, { lineWidth: 0, defaultStringType: 'QUOTE_DOUBLE' })
      break
    case 'toml':
      output = toml(data)
      break
    case 'lang':
      output = Array.from(data, ([k, v]) => langEntry(k, v) + '\n').join('')
      break
    case 'properties':
      output = properties(data)
      break
    default:
      throw new Error('Unknown output format')
  }
  if (/[\uD800-\uDFFF]/u.test(output) || !equal(data, parse(output, to)))
    throw new Error('Conversion failed verification')
  return output
}
