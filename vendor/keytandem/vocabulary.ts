import type { Row } from './check.js'
import { validateUnicode, type Mapping } from './model.js'

export interface Term {
  source: string
  target: string
}
interface Branch {
  next: Map<string, Branch>
  term?: Term
}
function branch(): Branch {
  return { next: new Map() }
}
function word(c: string | undefined) {
  return !!c && /[a-zA-Z0-9_]/.test(c)
}
function boundary(text: string, i: number) {
  return !word(text[i - 1]) || !word(text[i])
}

export class Glossary {
  private readonly root = branch()
  readonly entries: Term[] = []
  constructor(pairs: Iterable<readonly [string, string]> = []) {
    for (const [source, target] of pairs) {
      if (
        typeof source !== 'string' ||
        typeof target !== 'string' ||
        !source.trim() ||
        !target.trim()
      )
        throw Error('Expected non-empty glossary terms')
      validateUnicode(source)
      validateUnicode(target)
      let node = this.root
      for (let i = 0; i < source.length; i++) {
        const c = source[i]!
        if (!node.next.has(c)) node.next.set(c, branch())
        node = node.next.get(c)!
      }
      if (node.term) throw Error('Duplicate glossary term')
      node.term = Object.freeze({ source, target })
      this.entries.push(node.term)
    }
    Object.freeze(this.entries)
  }
  static from(mapping: Mapping) {
    const pairs: [string, string][] = []
    for (const [k, v] of mapping) {
      if (typeof v !== 'string') throw Error('Expected a flat glossary of strings')
      pairs.push([k, v])
    }
    return new Glossary(pairs)
  }
  /** Leftmost longest, case sensitive. Treat ASCII word fragments as part of the same word. */
  matches(text: string) {
    const terms = new Set<Term>()
    if (!this.entries.length) return []
    for (let i = 0; i < text.length; i++) {
      if (!boundary(text, i)) continue
      let node = this.root,
        match: Term | undefined
      for (let j = i; j < text.length; j++) {
        const next = node.next.get(text[j]!)
        if (!next) break
        node = next
        if (node.term && boundary(text, j + 1)) match = node.term
      }
      if (match) {
        terms.add(match)
        i += match.source.length - 1
      }
    }
    return [...terms]
  }
  missing(source: string, translation: string) {
    return this.matches(source).filter(({ target }) => {
      let at = -1
      while ((at = translation.indexOf(target, at + 1)) !== -1)
        if (boundary(translation, at) && boundary(translation, at + target.length)) return false
      return true
    })
  }
}

type Side = 'left' | 'right'
interface Group<T> {
  rows: T[]
  first?: string
  varied: boolean
}
export interface Suggestion {
  text: string
  count: number
  path: string[]
}

/** Index exact source strings. Rebuild on structural changes or reference edits. */
export class TranslationMemory<T extends Row = Row> {
  private readonly groups = new Map<string, Group<T>>()
  private readonly target: Side
  constructor(
    rows: readonly T[],
    readonly reference: Side = 'left',
  ) {
    this.target = reference === 'left' ? 'right' : 'left'
    for (const row of rows) {
      const source = row[reference]
      if (typeof source !== 'string' || !source.trim()) continue
      let group = this.groups.get(source)
      if (!group) {
        group = { rows: [], varied: false }
        this.groups.set(source, group)
      }
      group.rows.push(row)
      this.count(group, row)
    }
  }
  private count(group: Group<T>, row: T) {
    const text = row[this.target]
    if (typeof text !== 'string' || !text.trim()) return
    group.first ??= text
    if (group.first !== text) group.varied = true
  }
  private group(row: Row) {
    const source = row[this.reference]
    return typeof source === 'string' ? this.groups.get(source) : undefined
  }
  inconsistent(row: Row) {
    const text = row[this.target]
    return typeof text === 'string' && !!text.trim() && !!this.group(row)?.varied
  }
  /** Re-evaluate only siblings with the same source after changing a target value. */
  refresh(row: T): readonly T[] {
    const group = this.group(row)
    if (!group) return [row]
    const previouslyVaried = group.varied
    delete group.first
    group.varied = false
    for (const item of group.rows) this.count(group, item)
    return previouslyVaried === group.varied ? [row] : group.rows
  }
  suggestions(row: T, eligible: (other: T) => boolean = () => true) {
    const result = new Map<string, Suggestion>()
    for (const other of this.group(row)?.rows ?? []) {
      const text = other[this.target]
      if (
        other === row ||
        typeof text !== 'string' ||
        !text.trim() ||
        text === row[this.target] ||
        !eligible(other)
      )
        continue
      const seen = result.get(text)
      if (seen) seen.count++
      else result.set(text, { text, count: 1, path: other.path })
    }
    return [...result.values()].sort((a, b) => b.count - a.count)
  }
}
