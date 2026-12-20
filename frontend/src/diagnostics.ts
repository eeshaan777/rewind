// GCC's display columns and Monaco's UTF-16 offsets need not agree. Use lines.
export function diagnosticLines(text?: string) {
  if (!text) return []
  const found = text.matchAll(/^main\.cpp:(\d+)(?::\d+)?: (?:fatal )?error:/gm)
  return [...new Set(Array.from(found, match => Number(match[1])))].filter(n => n > 0)
}
