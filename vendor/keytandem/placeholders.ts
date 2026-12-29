// Compare the argument each conversion consumes, not the position of its spelling.
// Formatting flags and constant width/precision do not change the argument.
export const printf = /%%|%(?:([1-9]\d*)\$)?[-+#,(]*\d*(?:\.\d+)?([sSdifeEgGxXobBcCu])/g
function tokens(text: string): string[] | null {
  const named = /\{[a-zA-Z_][a-zA-Z_0-9]*\}/g
  if (text.includes('${') || /[{}]/.test(text.replace(named, ''))) return null
  const found: string[] = text.match(named) ?? []
  const spec = new RegExp(printf.source, 'y')
  let implicit = 1
  for (let i = text.indexOf('%'); i >= 0; i = text.indexOf('%', i + 1)) {
    spec.lastIndex = i
    const match = spec.exec(text)
    if (!match) {
      // A bare percent (e.g. "100% done") is ordinary text.
      if (/^%(?:\d+\$|\*|<|[.#][*\d]|[tT][a-zA-Z])/.test(text.slice(i))) return null
      continue
    }
    if (match[0] !== '%%') found.push('%' + (match[1] ?? implicit++) + '$' + match[2])
    i = spec.lastIndex - 1
  }
  return found.sort()
}

// Sorted multisets retain repeated arguments and make the explanation deterministic.
export function comparePlaceholders(reference: string, target: string) {
  const a = tokens(reference),
    b = tokens(target)
  if (!a || !b) return null
  const missing: string[] = [],
    extra: string[] = []
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    if (j === b.length || (i < a.length && a[i]! < b[j]!)) missing.push(a[i++]!)
    else if (i === a.length || b[j]! < a[i]!) extra.push(b[j++]!)
    else {
      i++
      j++
    }
  }
  return missing.length || extra.length ? { missing, extra } : undefined
}
