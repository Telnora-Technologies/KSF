package usecase

// The sentence table for asking the Guardian for equipment (see sentences_harness_test.go). Any field officer on an
// operation may ask (team member, team lead, Gideon, traffic officer); the Admin may too. M&E and the Secretary may not,
// so for them the Assistant starts no task at all.

import "testing"

func TestSentencesInventoryRequest(t *testing.T) {
	const flow = "inv-ask-equipment"
	var rows []sentenceCase
	say := func(role, want string, texts ...string) {
		for _, s := range texts {
			rows = append(rows, sc(role, s, want))
		}
	}
	asking := []string{
		"ask for 10 vests", "ask for equipment", "request equipment", "i need equipment", "we need vests", "we need 10 vests",
		"i need radios", "i need 2 radios", "i need 2 radios for the gate operation", "ask for 5 torches", "ask for radios",
		"abeg i need vests", "abeg we need radios", "i need vests for my operation", "request vests", "request radios",
		"ask the guardian for vests", "ask the guardian for 20 vests",
	}
	for _, role := range []string{"member", "lead", "gideon", "traffic"} {
		say(role, flow, asking...)
	}
	// spelling slips and short forms people really type
	for _, role := range []string{"member", "traffic"} {
		say(role, flow, "ask for equpment", "reqest equipment", "i nead vests", "we need radioss", "i need equipement", "ask for vestss")
	}
	say("admin", flow, "ask for 10 vests", "request equipment", "i need equipment")

	// M&E and the Secretary do not ask for equipment: no task starts
	for _, role := range []string{"me", "secretary"} {
		say(role, "", "ask for 10 vests", "ask for equipment", "request equipment", "i need 2 radios", "we need vests", "i need equipment")
	}
	t.Logf("rows: %d", len(rows))
	checkSentences(t, rows)
}
