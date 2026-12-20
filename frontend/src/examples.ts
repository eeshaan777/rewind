import type { Trace } from './trace'
import search from './recordings/search.json'
import fibonacci from './recordings/fibonacci.json'
import references from './recordings/references.json'
import vector from './recordings/vector.json'
import prefix from './recordings/prefix.json'

export type Program = { source: string; stdin: string }
type Example = Program & {
  title: string; result?: Trace; line?: number; tree?: boolean; memory?: boolean
  guides?: Record<string, string[]>; primaryIndex?: string
}

// These guides are authored for the bundled source. Never guess an index
// relationship from the names or values in an edited program.
export const examples: Record<string, Example> = {
  'search.cpp': { ...search, result: search.result as Trace, title: 'Binary search', line: 9,
    guides: { a: ['low', 'mid', 'high'] }, primaryIndex: 'mid' },
  'fibonacci.cpp': { ...fibonacci, result: fibonacci.result as Trace, title: 'Fibonacci', tree: true },
  'references.cpp': { ...references, result: references.result as Trace, title: 'Pointers & references',
    line: 5, memory: true },
  'vector.cpp': { ...vector, result: vector.result as Trace, title: 'Vector sort', line: 11 },
  'prefix.cpp': { ...prefix, result: prefix.result as Trace, title: 'Prefix sums', line: 14,
    guides: { sums: ['i'] }, primaryIndex: 'i' },
  'main.cpp': { title: 'Scratch file', source: '#include <iostream>\n\nint main() {\n    \n    return 0;\n}\n', stdin: '' },
}

export function preview(file: string, program: Program) {
  const example = examples[file]
  if (!example || example.source !== program.source || example.stdin !== program.stdin) return {}
  const { result, tree, memory, line } = example
  if (!result) return {}
  const lastId = Math.max(...result.steps.map(s => s.frames[0].callId))
  const index = result.steps.findIndex(s => line ? s.frames[0].line === line : s.frames[0].callId === lastId)
  return { result, tree: !!tree, panel: memory ? 'memory' as const : 'inspect' as const,
    index: Math.max(0, index) }
}
