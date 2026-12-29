// Compare the argument each conversion consumes, not the position of its spelling.
// Formatting flags and constant width/precision do not change the argument.
export function tokens(text: string): string | null {
  const named = /\{[a-zA-Z_][a-zA-Z_0-9]*\}/g
  if (text.includes('${') || /[{}]/.test(text.replace(named, ''))) return null
  const found: string[] = text.match(named) ?? []
  const spec = /%%|%(?:([1-9]\d*)\$)?[-+#,(]*\d*(?:\.\d+)?([sSdifeEgGxXobBcCu])/y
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
  return found.sort().join('|')
}
