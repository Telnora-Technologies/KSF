package usecase

// Money stays inside the Finance files of the Assistant: only finance_*.go may import the Finance use case, and
// only that package (never its model or tables); no other file of the Assistant mentions a Finance table, the
// naira sign or an amount helper. (The rule for the whole server is in pkg/finance/usecase/isolation_test.go.)

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOnlyTheFinanceFilesTouchMoney(t *testing.T) {
	files, err := filepath.Glob("*.go")
	require.NoError(t, err)
	tables := regexp.MustCompile(`fin_(ledger|accounts|budgets|allocations|receipts|audit|months|settings|categories|projects|advances|retirements|counts|bank_checks|warnings|job_runs)`)
	importLine := regexp.MustCompile(`"github.com/ksf-service/pkg/finance/[a-z]+"`)
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		b, err := os.ReadFile(f)
		require.NoError(t, err)
		src := string(b)
		isFinance := strings.HasPrefix(f, "finance_")
		for _, imp := range importLine.FindAllString(src, -1) {
			require.True(t, isFinance, "%s imports %s; only finance_*.go may", f, imp)
			require.Equal(t, `"github.com/ksf-service/pkg/finance/usecase"`, imp, "%s may import only the Finance use case, never its model, api or tables", f)
		}
		require.Empty(t, tables.FindAllString(src, -1), "%s names a Finance table", f)
		if !isFinance {
			require.NotContains(t, src, "₦", "%s writes an amount", f)
			require.NotContains(t, src, "ParseKobo", f)
			require.NotContains(t, src, "formatNaira", f)
			require.NotContains(t, src, "koboOfField", f)
		}
	}
}
