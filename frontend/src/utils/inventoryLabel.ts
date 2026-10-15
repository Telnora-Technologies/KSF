// How an inventory item is shown to people: the NAME first, with the code as a small second label when a rename
// made them different ("walkie 3" with "code Radio 3"). A code that just starts with the name ("Radio 3" for
// "Radio") is shown alone, because it already says both.
export const itemParts = (name: string | undefined, code: string): { main: string; sub?: string } => {
  const n = (name ?? '').trim()
  if (!n || n.toLowerCase() === code.toLowerCase() || code.toLowerCase().startsWith(n.toLowerCase())) return { main: code }
  return { main: n, sub: `code ${code}` }
}

// The same thing as one sentence: "walkie 3 (code Radio 3)".
export const itemSentence = (name: string | undefined, code: string): string => {
  const p = itemParts(name, code)
  return p.sub ? `${p.main} (${p.sub})` : p.main
}
