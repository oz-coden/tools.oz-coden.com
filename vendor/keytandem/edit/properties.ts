import { Properties, PropertiesNodeType } from 'properties-file/parser'
import type { Scalar } from '../model.js'
import { addLine, splice } from './text.js'

import { escapeProperty } from '../encode.js'

export function properties(text: string, path: readonly string[], value: Scalar) {
  if (path.length !== 1 || typeof value !== 'string')
    throw new Error('Properties requires a flat key and string value')
  const key = path[0]!
  for (const n of new Properties(text).nodes) {
    if (n.type !== PropertiesNodeType.PROPERTY || n.key !== key) continue
    const starts = [0]
    for (const m of text.matchAll(/\r\n?|\n/g)) starts.push(m.index! + m[0].length)
    const start = starts[n.startingLineNumber - 1]!
    const end = starts[n.endingLineNumber - 1]! + n.rawLines.at(-1)!.length
    const separator = n.separatorLeading + (n.separatorChar ?? '') + n.separatorTrailing
    const prefix = n.leadingWhitespace + n.escapedKey + separator
    if (!n.rawLines[0]!.startsWith(prefix))
      throw new Error('Cannot edit a continued Properties key')
    return splice(text, start + prefix.length, end, (separator ? '' : '=') + escapeProperty(value))
  }
  return addLine(text, text.length, escapeProperty(key, true) + '=' + escapeProperty(value))
}
