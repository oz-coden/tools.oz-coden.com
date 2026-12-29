import { editLang } from '../lang.js'
import { parse, type Format } from '../formats.js'
import { equal, kind, scalar, validateUnicode, type Scalar, type Mapping } from '../model.js'
import { json } from './json.js'
import { yaml } from './yaml.js'
import { toml } from './toml.js'
import { properties } from './properties.js'

const writers = { json, yaml, toml, properties, lang: editLang }

/** Set one scalar by structural path. The returned text has been parsed and checked. */
export function setValue(source: string, format: Format, path: readonly string[], value: Scalar) {
  return writeScalar(source, format, path, value, false)
}

/** Insert only. Never replace an existing key, even if its value is null or empty. */
export function addKey(source: string, format: Format, path: readonly string[], value: Scalar) {
  return writeScalar(source, format, path, value, true)
}

function writeScalar(
  source: string,
  format: Format,
  path: readonly string[],
  value: Scalar,
  createOnly: boolean,
): string {
  if (!Array.isArray(path) || !path.length || path.some((k) => typeof k !== 'string'))
    throw new Error('Expected a non-empty path of string keys')
  scalar(value)
  path.forEach(validateUnicode)
  const expected = parse(source, format)
  let parent: Mapping = expected
  for (const key of path.slice(0, -1)) {
    if (!parent.has(key)) parent.set(key, new Map())
    const next = parent.get(key)
    if (!(next instanceof Map)) throw new Error('Cannot add a key under a scalar or array')
    parent = next
  }
  const key = path.at(-1)!
  const before = parent.get(key)
  if (before !== undefined) {
    if (createOnly) throw new Error('Key already exists')
    if (kind(before) !== kind(value)) throw new Error('Cannot change the type of an existing value')
    if (Object.is(before, value)) return source
  }
  parent.set(key, value)
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const output = bom + writers[format](source.slice(bom.length), path, value)
  if (!equal(expected, parse(output, format))) throw new Error('Edit failed verification')
  return output
}
