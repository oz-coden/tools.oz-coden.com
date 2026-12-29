export function splice(text: string, start: number, end: number, replacement: string) {
  return text.slice(0, start) + replacement + text.slice(end)
}

export function eol(text: string) {
  return text.match(/\r\n?|\n/)?.[0] ?? '\n'
}

export function indentAt(text: string, offset: number) {
  const start = Math.max(text.lastIndexOf('\n', offset - 1), text.lastIndexOf('\r', offset - 1)) + 1
  return text.slice(start, offset).match(/^[ \t]*/)![0]
}

// Insert after a complete line, keeping any trailing comment on that line.
export function addLine(text: string, offset: number, content: string) {
  const nl = eol(text)
  const lead = offset > 0 && !/[\r\n]/.test(text[offset - 1]!) ? nl : ''
  const tail = offset < text.length || /[\r\n]$/.test(text) ? nl : ''
  return splice(text, offset, offset, lead + content + tail)
}

export function endOfLine(text: string, offset: number) {
  const match = /\r\n?|\n/g
  match.lastIndex = offset
  return match.exec(text) ? match.lastIndex : text.length
}
