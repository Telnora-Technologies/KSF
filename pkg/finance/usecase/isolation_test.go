package usecase

// Money is private to Finance. This test fails if any other part of the server (Findings, Insights, analytics,
// search, the Assistant, the admin pages, user lists...) ever starts to read a Finance table or import the
// Finance code.
//
// The allowlist is deliberately narrow and explicit:
//   - cmd/intialize.go: the start-up wiring (routes and tables).
//   - cmd/scheduler.go: may import the Finance use case package to start the Finance job. Nothing else about
//     money (no table names) may appear there.
//   - pkg/assistant/usecase/finance_*.go: the Finance Assistant helper's files may import the Finance use case
//     package. Table names are still forbidden there; they must go through the use case functions.
//   - the mobile and web screens are not Go and are not scanned.
// Every other Go file in the server must mention none of it.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

const financeUsecaseImport = "github.com/ksf-service/pkg/finance/usecase"

func TestNoOtherModuleTouchesMoney(t *testing.T) {
	root, err := filepath.Abs("../../..")
	require.NoError(t, err)
	needles := []string{"pkg/finance", "fin_ledger", "fin_accounts", "fin_budgets", "fin_allocations", "fin_receipts", "fin_audit", "fin_months", "fin_settings", "fin_categories", "fin_projects",
		"fin_advances", "fin_retirements", "fin_retirement_lines", "fin_counts", "fin_bank_checks", "fin_warnings", "fin_warning_settings", "fin_job_runs", "fin_advance_reminders", "fin_receipt_numbers", "fin_budget_changes", "fin_doc_numbers", "fin_document_issues", "fin_seat_codes", "fin_devices", "fin_seat_proposals", "fin_seat_decisions", "fin_confirm_links"}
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
			content := string(b)
			if allowedToImportFinanceUsecase(rel) {
				content = strings.ReplaceAll(content, financeUsecaseImport, "")
			}
			for _, n := range needles {
				if strings.Contains(content, n) {
					hits = append(hits, rel+" mentions "+n)
				}
			}
			return nil
		})
	}
	require.Empty(t, hits, "nothing outside pkg/finance may read or import money")
}

// allowedToImportFinanceUsecase is the explicit, narrow allowlist described above.
func allowedToImportFinanceUsecase(rel string) bool {
	if rel == "cmd/scheduler.go" {
		return true
	}
	dir, file := filepath.ToSlash(filepath.Dir(rel)), filepath.Base(rel)
	return dir == "pkg/assistant/usecase" && strings.HasPrefix(file, "finance_")
}

func TestIsolationAllowlistIsNarrow(t *testing.T) {
	require.True(t, allowedToImportFinanceUsecase("cmd/scheduler.go"))
	require.True(t, allowedToImportFinanceUsecase("pkg/assistant/usecase/finance_flows.go"))
	for _, no := range []string{"cmd/file_create.go", "pkg/assistant/usecase/admin_agent.go", "pkg/assistant/usecase/sub/finance_x.go",
		"pkg/findings/usecase/engine.go", "pkg/users/usecase/users_usecase.go", "utils/http/request.go", "main.go"} {
		require.False(t, allowedToImportFinanceUsecase(no), no)
	}
}
