import { align } from './check.js'
import { equal, type Mapping, type Value } from './model.js'
import { parse, type Format } from './formats.js'
import { renameKey } from './edit/keys.js'

export interface SourceUpdate {
  path: string[]
  kind: 'added' | 'changed' | 'removed'
  previous: Value | undefined
  current: Value | undefined
  target: Value | undefined
  needsReview: boolean
  rename?: { from: string[]; translation: string }
}

function lookup(root: Mapping, path: readonly string[]) {
  let node: Value | undefined = root
  for (const key of path) {
    if (!(node instanceof Map)) return undefined
    node = node.get(key)
  }
  return node
}

/** Compare the source revisions first. A translation alone cannot establish freshness. */
export function reviewUpdates(
  previous: Mapping,
  current: Mapping,
  target: Mapping,
): SourceUpdate[] {
  const changes: SourceUpdate[] = []
  // Index each visited parent once. An unchanged sibling with the same text is also ambiguous.
  const indexes = new Map<Mapping, Map<string, string | null>>()
  function unique(parent: Mapping, text: string) {
    let index = indexes.get(parent)
    if (!index) {
      index = new Map()
      for (const [key, value] of parent) {
        if (typeof value === 'string') index.set(value, index.has(value) ? null : key)
      }
      indexes.set(parent, index)
    }
    return index.get(text)
  }
  for (const { path, left, right } of align(previous, current)) {
    if (left !== undefined && right !== undefined && equal(left, right)) continue
    const translated = lookup(target, path)
    const kind = left === undefined ? 'added' : right === undefined ? 'removed' : 'changed'
    const update: SourceUpdate = {
      path,
      kind,
      previous: left,
      current: right,
      target: translated,
      needsReview:
        kind === 'changed' &&
        translated !== undefined &&
        (typeof translated !== 'string' || Boolean(translated.trim())),
    }
    changes.push(update)
    if (kind !== 'added' || typeof right !== 'string' || !right.trim() || translated !== undefined)
      continue
    const parent = path.slice(0, -1)
    const before = lookup(previous, parent),
      after = lookup(current, parent),
      dest = lookup(target, parent)
    if (!(before instanceof Map && after instanceof Map && dest instanceof Map)) continue
    const oldKey = unique(before, right)
    if (typeof oldKey !== 'string' || after.has(oldKey) || unique(after, right) !== path.at(-1))
      continue
    const value = dest.get(oldKey)
    if (typeof value === 'string' && value.trim())
      update.rename = { from: [...parent, oldKey], translation: value }
  }
  return changes
}

/** Recompute the suggestion against the exact text to be edited. Never overwrite a destination. */
export function carryTranslation(
  previous: Mapping,
  current: Mapping,
  source: string,
  format: Format,
  path: readonly string[],
) {
  const candidate = reviewUpdates(previous, current, parse(source, format)).find(
    (u) => u.path.length === path.length && u.path.every((key, i) => key === path[i]),
  )
  if (!candidate?.rename) throw Error('No unambiguous rename for this destination')
  return renameKey(source, format, candidate.rename.from, path.at(-1)!)
}
