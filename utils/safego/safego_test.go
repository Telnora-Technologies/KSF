package safego

import (
	"bytes"
	"go/ast"
	"go/parser"
	"go/token"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return &buf
}

// A background job that crashes must NOT take anything down: without Recover Go
// would end this whole test process. The crash is logged with the job's name.
func TestRecoverKeepsTheProcessAlive(t *testing.T) {
	buf := captureLog(t)
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		defer Recover("test.crashingJob")
		panic("something unexpected")
	}()
	wg.Wait()

	out := buf.String()
	if !strings.Contains(out, "BACKGROUND JOB CRASHED") || !strings.Contains(out, "test.crashingJob") || !strings.Contains(out, "something unexpected") {
		t.Fatalf("the crash must be logged with the job name and reason, got: %q", out)
	}
	if !strings.Contains(out, "goroutine") {
		t.Fatalf("the stack must be logged to make the crash findable")
	}
}

// A job that finishes normally is left alone and logs nothing.
func TestRecoverIsSilentWhenNothingGoesWrong(t *testing.T) {
	buf := captureLog(t)
	func() {
		defer Recover("test.fineJob")
	}()
	if buf.Len() != 0 {
		t.Fatalf("nothing should be logged, got %q", buf.String())
	}
}

// One bad round of a repeating job does not stop the next round.
func TestRunSurvivesAPanicAndTheNextRoundStillRuns(t *testing.T) {
	captureLog(t)
	rounds := 0
	Run("test.round1", func() { rounds++; panic("round 1 failed") })
	Run("test.round2", func() { rounds++ })
	Run("test.round3", func() { rounds++ })
	if rounds != 3 {
		t.Fatalf("all three rounds must run, ran %d", rounds)
	}
}

// ---------------------------------------------------------------------------
// The permanent guard: every background goroutine in the server must start with
// `defer safego.Recover(...)`. A future `go func() {...}()` without it would
// let one bug end the whole process for every user.
// ---------------------------------------------------------------------------

func isRecoverCall(call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	pkg, ok := sel.X.(*ast.Ident)
	if !ok {
		return false
	}
	// safego.Recover, or the import jobs' own bulkjobUsecase.RecoverJob (it turns a
	// panic into a "failed" job record and keeps the server up).
	return (pkg.Name == "safego" && sel.Sel.Name == "Recover") || sel.Sel.Name == "RecoverJob"
}

func startsWithRecover(body *ast.BlockStmt) bool {
	if body == nil || len(body.List) == 0 {
		return false
	}
	// the safety net may be the first or (behind another defer) the second
	// statement: `defer safego.Recover(..)` must come before any other work
	for i, stmt := range body.List {
		d, ok := stmt.(*ast.DeferStmt)
		if !ok {
			return false
		}
		if isRecoverCall(d.Call) {
			return true
		}
		if i >= 1 {
			return false
		}
	}
	return false
}

// unprotectedGoStatements returns a description of every `go` statement whose
// function does not begin with the safety net. Named functions are looked up in
// `decls` (name -> declarations across the whole codebase).
func unprotectedGoStatements(fset *token.FileSet, files map[string]*ast.File) []string {
	decls := map[string][]*ast.FuncDecl{}
	for path, f := range files {
		// the safety-net package's own helpers (Run, Recover) are not background
		// jobs, and their names must not be confused with a job of the same name
		if strings.Contains(filepath.ToSlash(path), "/utils/safego/") {
			continue
		}
		for _, d := range f.Decls {
			if fd, ok := d.(*ast.FuncDecl); ok {
				decls[fd.Name.Name] = append(decls[fd.Name.Name], fd)
			}
		}
	}
	var bad []string
	for path, f := range files {
		ast.Inspect(f, func(n ast.Node) bool {
			gs, ok := n.(*ast.GoStmt)
			if !ok {
				return true
			}
			pos := fset.Position(gs.Pos())
			where := filepath.ToSlash(path) + ":" + itoa(pos.Line)
			switch fn := gs.Call.Fun.(type) {
			case *ast.FuncLit:
				if !startsWithRecover(fn.Body) {
					bad = append(bad, where+" (go func literal has no safego.Recover)")
				}
			case *ast.Ident:
				bad = append(bad, checkNamed(decls, fn.Name, where)...)
			case *ast.SelectorExpr:
				bad = append(bad, checkNamed(decls, fn.Sel.Name, where)...)
			default:
				bad = append(bad, where+" (unrecognised go statement)")
			}
			return true
		})
	}
	return bad
}

func checkNamed(decls map[string][]*ast.FuncDecl, name, where string) []string {
	found := decls[name]
	if len(found) == 0 {
		return []string{where + " (go " + name + ": function not found to check)"}
	}
	var bad []string
	for _, fd := range found {
		if !startsWithRecover(fd.Body) {
			bad = append(bad, where+" (go "+name+": that function has no safego.Recover)")
		}
	}
	return bad
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}

func parseSource(t *testing.T, src string) (*token.FileSet, map[string]*ast.File) {
	t.Helper()
	fset := token.NewFileSet()
	f, err := parser.ParseFile(fset, "x.go", src, 0)
	if err != nil {
		t.Fatal(err)
	}
	return fset, map[string]*ast.File{"x.go": f}
}

// The guard itself must be able to tell protected from unprotected code.
func TestGuardRecognisesProtectedAndUnprotectedJobs(t *testing.T) {
	protected := `package p
func a() {
	go func() {
		defer safego.Recover("p.a")
		work()
	}()
	go named()
}
func named() {
	defer safego.Recover("p.named")
}
func imp() { go runImport(1) }
func runImport(id int) {
	defer bulkjobUsecase.RecoverJob(id)
}`
	if bad := unprotectedGoStatements(parseSource(t, protected)); len(bad) != 0 {
		t.Fatalf("protected code must pass, got %v", bad)
	}

	unprotected := `package p
func a() {
	go func() { work() }()
	go named()
	go func() {
		work()
		defer safego.Recover("too late")
	}()
}
func named() { work() }`
	if bad := unprotectedGoStatements(parseSource(t, unprotected)); len(bad) != 3 {
		t.Fatalf("all three unprotected jobs must be reported, got %d: %v", len(bad), bad)
	}
}

// THE GUARD: parse the whole server and require every background goroutine to
// be protected.
func TestEveryBackgroundJobIsProtected(t *testing.T) {
	root, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	skip := map[string]bool{"frontend": true, "ksf_mobile": true, "web": true, "node_modules": true, ".git": true, ".idea": true}
	fset := token.NewFileSet()
	files := map[string]*ast.File{}
	filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return nil
		}
		if info.IsDir() {
			if skip[info.Name()] {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		f, perr := parser.ParseFile(fset, path, nil, 0)
		if perr != nil {
			t.Errorf("could not parse %s: %v", path, perr)
			return nil
		}
		files[path] = f
		return nil
	})
	if len(files) < 100 {
		t.Fatalf("expected to find the whole server (100+ files), found %d under %s", len(files), root)
	}
	if bad := unprotectedGoStatements(fset, files); len(bad) != 0 {
		t.Fatalf("%d background job(s) can stop the whole server if they crash; start each with `defer safego.Recover(\"name\")`:\n  %s",
			len(bad), strings.Join(bad, "\n  "))
	}
}
