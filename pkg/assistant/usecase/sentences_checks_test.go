package usecase

// The sentence table for the problem checks, their limits and the morning summary (see sentences_harness_test.go for how a
// table works). Admin sentences must reach the right task; the same sentences said by anyone else must start nothing.

import (
	"strings"
	"testing"

	findingsModel "github.com/ksf-service/pkg/findings/model"
	"github.com/stretchr/testify/require"
)

func TestSentencesChecks(t *testing.T) {
	a := func(text, want string) sentenceCase { return sc("admin", text, want) }
	cases := []sentenceCase{
		// ---- the morning summary
		a("morning summary", "adm-morning"),
		a("give me the morning summary", "adm-morning"),
		a("brief me", "adm-morning"),
		a("brief me please", "adm-morning"),
		a("how is today looking", "adm-morning"),
		a("how is today looking abeg", "adm-morning"),
		a("what is on today", "adm-morning"),
		a("whats on today", "adm-morning"),
		a("what does today look like", "adm-morning"),
		a("anything starting today", "adm-morning"),
		a("what happened yesterday", "adm-morning"),
		a("give me the day's summary", "adm-morning"),
		a("could you give me the daily summary please", "adm-morning"),
		a("morning briefing", "adm-morning"),
		a("wetin happen yesterday", "adm-morning"),
		a("hows today looking", "adm-morning"),
		a("mornin summary", "adm-morning"),
		a("good morning", "briefing|"),

		// ---- which checks, which limits
		a("which checks are on", "adm-checks-list"),
		a("which problem checks are running", "adm-checks-list"),
		a("what are you watching for", "adm-checks-list"),
		a("what are you watching for abeg", "adm-checks-list"),
		a("show the problem checks", "adm-checks-list"),
		a("show me all the checks", "adm-checks-list"),
		a("list the checks", "adm-checks-list"),
		a("what are the limits", "adm-checks-list"),
		a("show the limits", "adm-checks-list"),
		a("how do the checks work", "adm-checks-list"),
		a("what do the problem checks watch", "adm-checks-list"),
		a("is the morning summary on", "adm-checks-list"),
		a("what time does the daily summary come", "adm-checks-list"),
		a("which checks are off", "adm-checks-list"),
		a("wich checks are on", "adm-checks-list"),
		a("i want to see the problem checks and their limits", "adm-checks-list"),

		// ---- turn a check off or on
		a("turn off the equipment check", "adm-check-set"),
		a("please turn off the equipment check", "adm-check-set"),
		a("stop watching letters nobody holds", "adm-check-set"),
		a("switch off the unassigned incident check", "adm-check-set"),
		a("turn off the check for operations without a gideon", "adm-check-set"),
		a("disable the stale incident check", "adm-check-set"),
		a("stop the background job check", "adm-check-set"),
		a("turn on the equipment check again", "adm-check-set"),
		a("switch the radios warning back on", "adm-check-set"),
		a("enable the refused check in warning", "adm-check-set"),
		a("dont warn me about equipment again", "adm-check-set"),
		a("abeg stop the routine check warning", "adm-check-set"),
		a("turn off the empty roster check", "adm-check-set"),
		a("turn of the equipment check", "adm-check-set"),
		a("stop warning me about actions nobody owns", "adm-check-set"),
		a("silence the check for admins who cannot get phone alerts", "adm-check-set"),
		a("turn off the check for forgotten check ins", "adm-check-set"),
		a("kindly switch off the stuck operation check", "adm-check-set"),
		a("turn off a check", "adm-check-set"),
		a("i want to switch off a problem check", "adm-check-set"),

		// ---- change a limit
		a("set the unassigned incident limit to 30 minutes", "adm-check-set"),
		a("warn me about unassigned incidents after 30 minutes", "adm-check-set"),
		a("make the refused check in warning 4", "adm-check-set"),
		a("change the stale incident limit to 8 hours", "adm-check-set"),
		a("set the equipment limit to 5", "adm-check-set"),
		a("change the letters limit to 48 hours", "adm-check-set"),
		a("wait 12 hours before warning me about actions nobody owns", "adm-check-set"),
		a("raise the refused check in limit to 5", "adm-check-set"),
		a("make the routine check warning 3 hours", "adm-check-set"),
		a("change the problem check limits", "adm-check-set"),
		a("change the limit for the unassigned incident check", "adm-check-set"),
		a("set the stale job limit to 5", "adm-check-set"),
		a("set d unassigned incident limit to 20 minutes", "adm-check-set"),
		a("lower the unassigned incident warning to 10", "adm-check-set"),
		a("watch moderate incidents after 4 times the limit", "adm-check-set"),
		a("set the unassigned incident moderate factor to 3 times", "adm-check-set"),
		a("make the stale incident check wait 3 times longer for moderate incidents", "adm-check-set"),

		// ---- put one back
		a("reset the stale incident check", "adm-check-set"),
		a("put the equipment check back to standard", "adm-check-set"),
		a("reset the letters nobody holds check", "adm-check-set"),
		a("restore the standard limits for refused check ins", "adm-check-set"),
		a("please reset the unassigned incident limits", "adm-check-set"),

		// ---- the daily morning summary
		a("turn off the morning notification", "adm-digest-set"),
		a("stop the daily summary", "adm-digest-set"),
		a("send my morning summary at 8", "adm-digest-set"),
		a("wake me with the summary at 7 am", "adm-digest-set"),
		a("no more morning messages", "adm-digest-set"),
		a("switch off the daily summary", "adm-digest-set"),
		a("turn on the morning summary", "adm-digest-set"),
		a("send me the morning summary at 6", "adm-digest-set"),
		a("change the morning summary to 9 am", "adm-digest-set"),
		a("i dont want the daily summary anymore", "adm-digest-set"),
		a("abeg stop the morning notification", "adm-digest-set"),
		a("send the morning summary by 5am", "adm-digest-set"),
		a("enable the daily summary", "adm-digest-set"),
		a("turn off morning summary notification", "adm-digest-set"),

		// ---- must NOT be taken for the checks (they go where they always went)
		a("check in Kemi at Ops Rising", "check-in-person|"),
		a("check for problems now", "adm-run-checks"),
		a("any problems", "adm-attention"),
		a("who checked in", "who-checked-in|"),
		a("close that problem", "adm-finding-resolve"),
		a("turn off the parking check", ""),

		// ---- other roles: nothing starts
		sc("secretary", "turn off the equipment check", ""),
		sc("secretary", "change the stale incident limit to 8 hours", ""),
		sc("secretary", "turn off the morning notification", ""),
		sc("secretary", "which checks are on", ""),
		sc("guardian", "reset the stale incident check", ""),
		sc("guardian", "stop watching letters nobody holds", ""),
		sc("guardian", "send my morning summary at 8", ""),
		sc("gideon", "turn off the equipment check", ""),
		sc("gideon", "what are you watching for", ""),
		sc("lead", "warn me about unassigned incidents after 30 minutes", ""),
		sc("lead", "stop the daily summary", ""),
		sc("member", "turn off the equipment check", ""),
		sc("member", "no more morning messages", ""),
		sc("me", "set the equipment limit to 5", ""),
		sc("traffic", "show the problem checks", ""),
	}
	if len(cases) < 85 {
		t.Fatalf("the table must hold at least 85 sentences, it holds %d", len(cases))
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
