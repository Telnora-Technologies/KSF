package usecase

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestStripTempPasswordsRemovesEveryPassword(t *testing.T) {
	in := `[{"row":2,"firstname":"Ada","success":true,"user_name":"ada.l","temp_password":"s3cretA"},` +
		`{"row":3,"firstname":"Bob","success":false,"error":"unknown role"},` +
		`{"row":4,"firstname":"Cy","success":true,"user_name":"cy.d","temp_password":"s3cretC","warning":"w"}]`

	out, changed := StripTempPasswords(in)
	if !changed {
		t.Fatal("expected the passwords to be removed")
	}
	if strings.Contains(out, "temp_password") || strings.Contains(out, "s3cret") {
		t.Fatalf("a password is still in the stored text: %s", out)
	}

	// Everything else about each row survives.
	var rows []map[string]interface{}
	if err := json.Unmarshal([]byte(out), &rows); err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 || rows[0]["user_name"] != "ada.l" || rows[1]["error"] != "unknown role" || rows[2]["warning"] != "w" {
		t.Fatalf("other fields were damaged: %s", out)
	}
}

func TestStripTempPasswordsLeavesCleanOrOddTextAlone(t *testing.T) {
	for _, in := range []string{
		"",
		`[]`,
		`[{"row":2,"success":false,"error":"x"}]`, // nothing to remove
		`{"created":[1],"failed":[]}`,             // a different job type's shape (workforce)
		`not json at all`,
	} {
		out, changed := StripTempPasswords(in)
		if changed || out != in {
			t.Errorf("input %q: got (%q, %v), want it returned unchanged", in, out, changed)
		}
	}
}

// Stripping twice must be harmless: the second read of a finished import sees
// no passwords and nothing breaks.
func TestStripTempPasswordsIsRepeatable(t *testing.T) {
	once, _ := StripTempPasswords(`[{"row":2,"temp_password":"abc"}]`)
	twice, changed := StripTempPasswords(once)
	if changed || twice != once {
		t.Fatalf("second strip changed the text: %q -> %q", once, twice)
	}
}
