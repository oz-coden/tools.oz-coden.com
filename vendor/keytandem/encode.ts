import type { Scalar } from './model.js'

export function literal(value: string | number | boolean | null) {
  return Object.is(value, -0) ? '-0' : JSON.stringify(value)
}

export function encodeToml(value: Exclude<Scalar, null>) {
  if (Object.is(value, -0)) return '-0.0'
  return literal(value).replaceAll('\x7f', '\\u007F')
}
export function encodeTomlKey(key: string) {
  return /^[\w-]+$/.test(key) ? key : encodeToml(key)
}

export function escapeProperty(input: string, key = false) {
  let out = ''
  for (const c of input) {
    if (key && !out && c === '\uFEFF') out += '\\uFEFF'
    else if (c === '\\' || (key && ' #!:='.includes(c)) || (!out && c === ' ')) out += '\\' + c
    else if (c === '\n') out += '\\n'
    else if (c === '\r') out += '\\r'
    else if (c === '\t') out += '\\t'
    else if (c === '\f') out += '\\f'
    else if (c < ' ') out += '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
    else out += c
  }
  return out
}
