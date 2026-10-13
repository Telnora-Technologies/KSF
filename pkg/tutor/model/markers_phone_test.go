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

// The phone side of the marker checks (the web side is markers_test.go). No device is needed: the files are read as text.
//
//	(a) every registry target for the phone has a real marker in the phone app's screens (not just in the id lists);
//	(b) every id in the phone id lists is known to the server registry;
//	(c) every screen key a lesson step uses can be opened on the phone and on the website.
//
// Every problem is printed at once.

const (
	phoneTutorDir     = "frontend/src/features/tutor"
	phoneTargetsFile  = "frontend/src/features/tutor/targets.ts"
	phoneScreensFile  = "frontend/src/features/tutor/tutorScreens.ts"
	webScreensFile    = "web/src/components/tutor/screens.ts"
	webGuidePanelFile = "web/src/components/shared/GuidePanel.tsx"
)

var quotedRe = regexp.MustCompile(`'([^']+)'`)

func readText(t *testing.T, root, rel string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(rel)))
	require.NoError(t, err, rel)
	return string(b)
}

// extraFiles lists the extra_*.ts files of a folder.
func extraFiles(t *testing.T, root, dir string) []string {
	t.Helper()
	m, err := filepath.Glob(filepath.Join(root, filepath.FromSlash(dir), "extra_*.ts"))
	require.NoError(t, err)
	require.NotEmpty(t, m, "no extra_*.ts files in "+dir)
	return m
}

// phoneIDLists returns every id named in ALL_TARGET_IDS and in the EXTRA_TARGETS_* lists, and the ids with no phone element.
func phoneIDLists(t *testing.T, root string) (ids []string, without map[string]bool) {
	t.Helper()
	src := readText(t, root, phoneTargetsFile)
	list := regexp.MustCompile(`(?s)ALL_TARGET_IDS\s*=\s*\[(.*?)\]\s*as const`).FindStringSubmatch(src)
	require.Len(t, list, 2, "ALL_TARGET_IDS not found in the phone targets.ts")
	for _, m := range quotedRe.FindAllStringSubmatch(list[1], -1) {
		ids = append(ids, m[1])
	}
	extra := regexp.MustCompile(`(?s)EXTRA_TARGETS_\w+\s*=\s*\[(.*?)\]`)
	for _, f := range extraFiles(t, root, phoneTutorDir) {
		b, err := os.ReadFile(f)
		require.NoError(t, err)
		for _, blk := range extra.FindAllStringSubmatch(string(b), -1) {
			for _, m := range quotedRe.FindAllStringSubmatch(blk[1], -1) {
				ids = append(ids, m[1])
			}
		}
	}
	without = map[string]bool{}
	if w := regexp.MustCompile(`(?s)TARGETS_WITHOUT_PHONE_ELEMENT[^=]*=\s*\[(.*?)\]`).FindStringSubmatch(src); len(w) == 2 {
		for _, m := range quotedRe.FindAllStringSubmatch(w[1], -1) {
			without[m[1]] = true
		}
	}
	return ids, without
}

func TestPhoneMarkersExistForEveryPhoneTarget(t *testing.T) {
	root := repoRoot(t)
	_, without := phoneIDLists(t, root)

	// Every .ts/.tsx under frontend/src and frontend/app, except the tutor's own folder (it only lists ids and draws the
	// overlay: an id named there is not a marker on a screen).
	var corpus strings.Builder
	tutorDir := filepath.Join(root, filepath.FromSlash(phoneTutorDir))
	for _, top := range []string{"src", "app"} {
		dir := filepath.Join(root, "frontend", top)
		if _, err := os.Stat(dir); err != nil {
			continue
		}
		err := filepath.Walk(dir, func(path string, info os.FileInfo, err error) error {
			if err != nil {
				return err
			}
			if info.IsDir() {
				if info.Name() == "node_modules" || path == tutorDir {
					return filepath.SkipDir
				}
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
	}
	text := corpus.String()

	// Accepted forms: id="x", tourId="x", tourId: 'x', tour: 'x', or the exact quoted id (a prop on a shared row component).
	var missing []string
	for _, target := range Targets {
		phone := false
		for _, p := range target.Platforms {
			if p == "phone" {
				phone = true
			}
		}
		if !phone || without[target.ID] {
			continue
		}
		if !strings.Contains(text, `"`+target.ID+`"`) && !strings.Contains(text, `'`+target.ID+`'`) {
			missing = append(missing, target.ID)
		}
	}
	sort.Strings(missing)
	require.Empty(t, missing, "these phone targets have no marker in frontend/src or frontend/app (wrap the element in <TourTarget id=\"...\"> or list the id in TARGETS_WITHOUT_PHONE_ELEMENT)")
}

func TestPhoneTargetListsMatchServerRegistry(t *testing.T) {
	root := repoRoot(t)
	ids, without := phoneIDLists(t, root)
	require.NotEmpty(t, ids)
	var unknown []string
	for _, id := range ids {
		if _, ok := TargetByID(id); !ok {
			unknown = append(unknown, id)
		}
	}
	for id := range without {
		if _, ok := TargetByID(id); !ok {
			unknown = append(unknown, id)
		}
	}
	sort.Strings(unknown)
	require.Empty(t, unknown, "the phone id lists name ids the server registry does not know")
}

// mapKeys reads the keys of the `key: [` entries inside the named object literals (SCREEN_CANDIDATES, EXTRA_CANDIDATES_*...).
func mapKeys(src string, declRe string) map[string][]string {
	out := map[string][]string{}
	blocks := regexp.MustCompile(`(?s)`+declRe+`[^=]*=\s*\{(.*?)\n\}`).FindAllStringSubmatch(src, -1)
	entry := regexp.MustCompile(`(?m)^\s*(?:'([^']+)'|([A-Za-z_][\w-]*))\s*:\s*\[([^\]]*)\]`)
	for _, b := range blocks {
		for _, m := range entry.FindAllStringSubmatch(b[1], -1) {
			key := m[1]
			if key == "" {
				key = m[2]
			}
			var vals []string
			for _, q := range quotedRe.FindAllStringSubmatch(m[3], -1) {
				vals = append(vals, q[1])
			}
			out[key] = vals
		}
	}
	return out
}

// Screen keys that are intentionally not mapped on a platform, with the reason. A key goes here only when the app really has
// no such screen; when it has one, fix the mapping in the matching extra_*.ts file instead.
var (
	phoneScreenAllowlist = map[string]string{}
	webScreenAllowlist   = map[string]string{
		// On the website the Assistant is a slide-over panel opened from a dashboard button (nav.assistant), not a ?page= page.
		// The steps point at its elements (assistant.input...), and a "screen" step there ends with the person's own tap.
		"assistant": "slide-over panel, no page",
		// Change Account Password is a pop-up on the Settings page, not a page of its own.
		"change_password": "pop-up on Settings, no page",
	}
)

func TestLessonScreensCanBeOpenedOnPhoneAndWeb(t *testing.T) {
	root := repoRoot(t)

	phone := mapKeys(readText(t, root, phoneScreensFile), `SCREEN_CANDIDATES`)
	for _, f := range extraFiles(t, root, phoneTutorDir) {
		b, err := os.ReadFile(f)
		require.NoError(t, err)
		for k, v := range mapKeys(string(b), `EXTRA_CANDIDATES_\w+`) {
			phone[k] = v
		}
	}
	web := mapKeys(readText(t, root, webScreensFile), `SCREEN_PAGES`)
	for _, f := range extraFiles(t, root, "web/src/components/tutor") {
		b, err := os.ReadFile(f)
		require.NoError(t, err)
		for k, v := range mapKeys(string(b), `EXTRA_SCREENS_\w+`) {
			web[k] = v
		}
	}
	require.NotEmpty(t, phone, "no phone screen mappings were read")
	require.NotEmpty(t, web, "no web screen mappings were read")

	// Pages of every role base in LAYOUT_PAGES (read loosely), plus "dashboard" and "chat" which every role has.
	layout := map[string]bool{"dashboard": true, "chat": true}
	lp := regexp.MustCompile(`(?s)LAYOUT_PAGES[^=]*=\s*\{(.*?)\n\};`).FindStringSubmatch(readText(t, root, webGuidePanelFile))
	require.Len(t, lp, 2, "LAYOUT_PAGES not found in GuidePanel.tsx")
	for _, m := range quotedRe.FindAllStringSubmatch(regexp.MustCompile(`'/[a-z-]+':`).ReplaceAllString(lp[1], ""), -1) {
		layout[m[1]] = true
	}
	require.Greater(t, len(layout), 10, "LAYOUT_PAGES was not read")

	norm := func(s string) string { return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(s)), "_", "-") }

	var problems []string
	seen := map[string]bool{}
	for _, l := range Lessons {
		for _, s := range l.Steps {
			key := s.Screen
			if key == "" || key == "dashboard" || key == "settings" || seen[key] {
				continue
			}
			seen[key] = true
			if _, ok := phone[key]; !ok {
				if _, allowed := phoneScreenAllowlist[key]; !allowed {
					problems = append(problems, "PHONE: screen key \""+key+"\" (lesson "+l.ID+", step "+s.ID+") has no entry in SCREEN_CANDIDATES / EXTRA_CANDIDATES_*")
				}
			}
			if _, allowed := webScreenAllowlist[key]; allowed {
				continue
			}
			pages, mapped := web[key]
			if !mapped {
				pages = []string{norm(key)}
			}
			found := false
			for _, p := range pages {
				if layout[p] {
					found = true
				}
			}
			if !found {
				how := "is not a page name in LAYOUT_PAGES"
				if mapped {
					how = "is mapped to " + strings.Join(pages, ", ") + " but none of those pages exists for any role"
				}
				problems = append(problems, "WEB: screen key \""+key+"\" (lesson "+l.ID+", step "+s.ID+") "+how)
			}
		}
	}
	sort.Strings(problems)
	require.Empty(t, problems, "lesson screens without a mapping:\n  "+strings.Join(problems, "\n  "))
}
