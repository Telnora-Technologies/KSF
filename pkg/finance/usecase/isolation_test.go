package usecase

// Money is private to Finance. This test fails if any other part of the server (Findings, Insights, analytics,
// search, the Assistant, the admin pages, user lists...) ever starts to read a Finance table or import the
// Finance code. The only allowed mention is the start-up wiring in cmd/intialize.go.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNoOtherModuleTouchesMoney(t *testing.T) {
	root, err := filepath.Abs("../../..")
	require.NoError(t, err)
	needles := []string{"pkg/finance", "fin_ledger", "fin_accounts", "fin_budgets", "fin_allocations", "fin_receipts", "fin_audit", "fin_months", "fin_settings", "fin_categories", "fin_projects"}
	var hits []string
	for _, dir := range []string{"pkg", "utils", "cmd", "middleware", "config", "main.go"} {
		_ = filepath.Walk(filepath.Join(root, dir), func(path string, info os.FileInfo, err error) error {
			if err != nil || info.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
				return nil
			}
			rel, _ := filepath.Rel(root, path)
			rel = filepath.ToSlash(rel)
			if strings.HasPrefix(rel, "pkg/finance/") || rel == "cmd/intialize.go" {
				return nil
			}
			b, _ := os.ReadFile(path)
			for _, n := range needles {
				if strings.Contains(string(b), n) {
					hits = append(hits, rel+" mentions "+n)
				}
			}
			return nil
		})
	}
	require.Empty(t, hits, "nothing outside pkg/finance may read or import money")
}
