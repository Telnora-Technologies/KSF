package model

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// These tests keep the website honest: every target the server says exists on the web must have a
// real marker in web/src, and every id the website lists must exist in the server registry.

func repoRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	require.NoError(t, err)
	for {
		_, errWeb := os.Stat(filepath.Join(dir, "web"))
		_, errMod := os.Stat(filepath.Join(dir, "go.mod"))
		if errWeb == nil && errMod == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		require.NotEqual(t, parent, dir, "could not find the repo root (web/ and go.mod)")
		dir = parent
	}
}

const webTargetsFile = "web/src/components/tutor/targets.ts"

func readWebTargets(t *testing.T, root string) (ids []string, without []string) {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(webTargetsFile)))
	require.NoError(t, err)
	src := string(b)

	list := regexp.MustCompile(`(?s)TUTOR_TARGETS\s*=\s*\[(.*?)\]\s*as const`).FindStringSubmatch(src)
	require.Len(t, list, 2, "TUTOR_TARGETS list not found in targets.ts")
	quoted := regexp.MustCompile(`'([^']+)'`)
	for _, m := range quoted.FindAllStringSubmatch(list[1], -1) {
		ids = append(ids, m[1])
	}

	if w := regexp.MustCompile(`(?s)TARGETS_WITHOUT_WEB_ELEMENT[^=]*=\s*\[(.*?)\]`).FindStringSubmatch(src); len(w) == 2 {
		for _, m := range quoted.FindAllStringSubmatch(w[1], -1) {
			without = append(without, m[1])
		}
	}
	return ids, without
}

func TestWebMarkersExistForEveryWebTarget(t *testing.T) {
	root := repoRoot(t)
	_, without := readWebTargets(t, root)
	skip := map[string]bool{}
	for _, id := range without {
		skip[id] = true
	}

	// Collect the text of every .ts/.tsx file under web/src except targets.ts and the extra_*.ts id lists (they only list ids, they are not markers).
	var corpus strings.Builder
	targetsPath := filepath.Join(root, filepath.FromSlash(webTargetsFile))
	err := filepath.Walk(filepath.Join(root, "web", "src"), func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.IsDir() || path == targetsPath || strings.HasPrefix(filepath.Base(path), "extra_") {
			return nil
		}
		if ext := filepath.Ext(path); ext != ".ts" && ext != ".tsx" {
			return nil
		}
		b, rerr := os.ReadFile(path)
		if rerr != nil {
			return rerr
		}
		corpus.Write(b)
		corpus.WriteByte('\n')
		return nil
	})
	require.NoError(t, err)
	text := corpus.String()

	var missing []string
	for _, target := range Targets {
		web := false
		for _, p := range target.Platforms {
			if p == "web" {
				web = true
			}
		}
		if !web || skip[target.ID] {
			continue
		}
		if !strings.Contains(text, `"`+target.ID+`"`) && !strings.Contains(text, `'`+target.ID+`'`) {
			missing = append(missing, target.ID)
		}
	}
	sort.Strings(missing)
	require.Empty(t, missing, "these web targets have no marker in web/src (add data-tour=\"id\" or list them in TARGETS_WITHOUT_WEB_ELEMENT)")
}

func TestWebTargetListMatchesServerRegistry(t *testing.T) {
	root := repoRoot(t)
	ids, without := readWebTargets(t, root)
	require.NotEmpty(t, ids)
	var unknown []string
	for _, id := range append(append([]string{}, ids...), without...) {
		if _, ok := TargetByID(id); !ok {
			unknown = append(unknown, id)
		}
	}
	require.Empty(t, unknown, "web targets.ts names ids the server registry does not know")
}
