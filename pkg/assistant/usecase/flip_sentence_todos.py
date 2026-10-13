"""Flip sentence-table rows from td(...) to sc(...) once they pass.

Usage (from the repo root):
  go test -count=1 ./pkg/assistant/usecase/ -run TestSentencesAdmin -v > out.txt
  python pkg/assistant/usecase/flip_sentence_todos.py out.txt pkg/assistant/usecase/sentences_admin_test.go

It reads the "FIXED|role|text" lines the test prints and rewrites each matching td("role", "text", "want", "why") row.
"""
import re
import sys

out, table = sys.argv[1], sys.argv[2]
fixed = set()
for line in open(out, encoding="utf-8", errors="replace"):
    m = re.search(r"FIXED\|([^|]*)\|(.*)$", line.rstrip("\n"))
    if m:
        fixed.add((m.group(1), m.group(2)))
src = open(table, encoding="utf-8").read()
count = 0
def go_unquote(s):
    return s.encode("utf-8").decode("unicode_escape").encode("latin-1").decode("utf-8") if "\\" in s else s
def repl(m):
    global count
    role, text, want = m.group(1), m.group(2), m.group(3)
    if (role, go_unquote(text)) in fixed:
        count += 1
        return 'sc("%s", "%s", "%s")' % (role, text, want)
    return m.group(0)
pat = re.compile(r'td\("([^"]*)",\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)",\s*"(?:[^"\\]|\\.)*"\)')
src = pat.sub(repl, src)
open(table, "w", encoding="utf-8", newline="").write(src)
print("flipped", count, "rows")
