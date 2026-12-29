import { readDocument, type Format } from '../formats.js'
import { type Mapping, type Scalar } from '../model.js'
import { literal } from '../encode.js'
import { langEntry } from '../lang.js'
import { insertionStyle } from './json.js'
import { addLine, splice } from './text.js'
import { validateEdit, writeScalar } from './index.js'

type Span = { start: number; end: number }

// Token boundaries belong to the exact validated source, never to a filename or display path.
function indexed(text: string, format: Format) {
  const bom = text.startsWith('\uFEFF') ? 1 : 0
  const spans = new WeakMap<Mapping, Map<string, Span>>()
  const ordered: Span[] = []
  let tail: ReturnType<typeof insertionStyle> | undefined
  function track(parent: Mapping, key: string, start: number, end: number) {
    const byKey = spans.get(parent) ?? new Map<string, Span>()
    const span = { start, end }
    ordered.push(span)
    byKey.set(key, span)
    spans.set(parent, byKey)
  }
  const data = readDocument(text, format, {
    root(body, node) {
      tail = insertionStyle(body, node)
      tail.at += bom
    },
    string(parent, key, start, end) {
      track(parent, key, start + bom, end + bom)
    },
  })
  function edit(path: readonly string[], value: string) {
    if (!path.length || (format !== 'json' && format !== 'lang')) return false
    validateEdit(path, value)
    let parent = data
    for (const key of path.slice(0, -1)) {
      const child = parent.get(key)
      if (!(child instanceof Map)) return false
      parent = child
    }
    const key = path.at(-1)!
    const span = spans.get(parent)?.get(key)
    // A JSON literal is one complete token. LANG can never introduce a line break.
    const token = format === 'json' ? literal(value) : langEntry(key, value).slice(key.length + 1)
    if (span) {
      if (parent.get(key) === value) return true
      const delta = token.length - (span.end - span.start)
      text = splice(text, span.start, span.end, token)
      if (delta) {
        for (const other of ordered)
          if (other.start > span.start) {
            other.start += delta
            other.end += delta
          }
        span.end += delta
        if (tail) tail.at += delta
      }
    } else if (parent === data && !parent.has(key)) {
      if (tail) {
        const prefix = tail.prefix + literal(key) + tail.colon
        const start = tail.at + prefix.length
        text = splice(text, tail.at, tail.at, prefix + token)
        tail.at = start + token.length
        tail.prefix = ',' + tail.gap
        track(parent, key, start, tail.at)
      } else {
        const body = text.slice(bom)
        const line = langEntry(key, value)
        const next = addLine(body, body.length, line)
        const start = bom + next.indexOf(line, body.length) + key.length + 1
        text = text.slice(0, bom) + next
        track(parent, key, start, start + value.length)
      }
    } else return false
    parent.set(key, value)
    return true
  }
  return {
    get text() {
      return text
    },
    data,
    edit,
  }
}

/** Single-owner editing session. Treat the parsed data view as read-only. */
export function openDocument(source: string, format: Format) {
  let state = indexed(source, format)
  return {
    get data() {
      return state.data
    },
    get text() {
      return state.text
    },
    set(path: readonly string[], value: Scalar) {
      if (typeof value === 'string' && state.edit(path, value)) return
      let checked: ReturnType<typeof indexed> | undefined
      writeScalar(state.text, format, path, value, false, state.data, (output) => {
        checked = indexed(output, format)
        return checked.data
      })
      if (checked) state = checked
    },
  }
}
