package usecase

// The sentence table for "send me a test of the morning summary" (see sentences_harness_test.go).

import (
	"strings"
	"testing"

	findingsModel "github.com/ksf-service/pkg/findings/model"
	"github.com/stretchr/testify/require"
)

func TestSentencesDigestTest(t *testing.T) {
	a := func(text, want string) sentenceCase { return sc("admin", text, want) }
	cases := []sentenceCase{
		a("send me the morning summary now", "adm-digest-test"),
		a("send me the morning summary right now", "adm-digest-test"),
		a("please send me the morning summary now", "adm-digest-test"),
		a("test the morning notification", "adm-digest-test"),
		a("test the morning summary", "adm-digest-test"),
		a("test my morning notification please", "adm-digest-test"),
		a("send me a test summary", "adm-digest-test"),
		a("send me a test morning summary", "adm-digest-test"),
		a("send me a test of the daily summary", "adm-digest-test"),
		a("send me a test notification for the morning summary", "adm-digest-test"),
		a("try the daily summary now", "adm-digest-test"),
		a("give me a sample of the morning notification", "adm-digest-test"),
		a("send me the daily briefing now", "adm-digest-test"),
		a("abeg send me the morning summary now", "adm-digest-test"),

		// ---- these keep going where they always went
		a("how is today looking", "adm-morning"),
		a("morning summary", "adm-morning"),
		a("give me the morning summary", "adm-morning"),
		a("brief me", "adm-morning"),
		a("what is on today", "adm-morning"),
		a("turn off the morning notification", "adm-digest-set"),
		a("stop the daily summary", "adm-digest-set"),
		a("send me the morning summary at 8", "adm-digest-set"),
		a("change the morning summary to 9 am", "adm-digest-set"),
		a("is the morning summary on", "adm-checks-list"),
		a("which checks are on", "adm-checks-list"),

		// ---- other roles: nothing starts
		sc("secretary", "send me the morning summary now", ""),
		sc("guardian", "test the morning notification", ""),
		sc("gideon", "send me a test summary", ""),
		sc("lead", "send me the morning summary now", ""),
		sc("member", "test the morning summary", ""),
		sc("traffic", "send me a test summary", ""),
	}
	w := newSentenceWorld(t)
	require.NoError(t, w.db.AutoMigrate(&findingsModel.Finding{}, &findingsModel.JobRun{}, &findingsModel.FindingSetting{}, &findingsModel.FindingDigestLog{}))
	misses, todo, _ := runSentences(t, w, cases)
	t.Logf("%d sentences, %d misses, %d todo", len(cases), len(misses), len(todo))
	if len(todo) > 0 {
		t.Logf("todo:\n  %s", strings.Join(todo, "\n  "))
	}
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}
