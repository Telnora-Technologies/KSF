// How an inventory item is shown to people: the NAME first, with the code as a small second label when a rename
// made them different ("walkie 3" with "code Radio 3"). `renamed` is the server's flag that somebody renamed the item:
// a renamed item always shows its name with the code beside it whenever the two differ (even "Radio" for "Radio 3").
// For an item nobody renamed the code is hidden when it adds nothing: the name is the code itself, or the code is just
// the name with a number after a space ("Radio" for "Radio 3"). A name that merely STARTS the code ("Radio 1" for code
// "Radio 14") is a rename, so the code stays visible.
export const itemParts = (name: string | undefined, code: string, renamed?: boolean): { main: string; sub?: string } => {
  const n = (name ?? '').trim()
  if (!n) return { main: code }
  const nl = n.toLowerCase()
  const cl = code.trim().toLowerCase()
  if (nl === cl) return { main: code }
  if (!renamed && cl.startsWith(nl + ' ') && /^\d+$/.test(cl.slice(nl.length + 1))) return { main: code }
  return { main: n, sub: `code ${code}` }
}

// The same thing as one sentence: "walkie 3 (code Radio 3)".
export const itemSentence = (name: string | undefined, code: string, renamed?: boolean): string => {
  const p = itemParts(name, code, renamed)
  return p.sub ? `${p.main} (${p.sub})` : p.main
}
