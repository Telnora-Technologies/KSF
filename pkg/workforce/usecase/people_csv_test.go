package usecase

import (
	"strings"
	"testing"

	workforceModel "github.com/ksf-service/pkg/workforce/model"
)

func TestParseWorkforcePeopleCSV(t *testing.T) {
	csvText := "\xef\xbb\xbfName,Age,Phone,Notes\n" + // BOM + capitals + an extra column
		"Ngozi Eze,34,0803 123 4567,ignored\n" +
		"\n" + // blank line
		"Musa Bello,41,08099887766,\n" +
		"Short Row,29\n" // missing phone column value

	rows, err := ParseWorkforcePeopleCSV(strings.NewReader(csvText))
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("want 3 people, got %d: %+v", len(rows), rows)
	}
	if rows[0].Row != 2 || rows[0].Name != "Ngozi Eze" || rows[0].AgeText != "34" || rows[0].Phone != "0803 123 4567" {
		t.Errorf("first row wrong: %+v", rows[0])
	}
	if rows[1].Row != 4 {
		t.Errorf("row numbers must match the spreadsheet (blank line counted): %+v", rows[1])
	}
	if _, err := rows[2].Details(); err == nil || !strings.Contains(err.Error(), "7 to 15 digits") {
		t.Errorf("a row with no phone must fail on its own: %v", err)
	}
	if d, err := rows[0].Details(); err != nil || d.PhoneNumber != "08031234567" || d.Age != 34 {
		t.Errorf("first row should be accepted and tidied: %+v %v", d, err)
	}
}

func TestParseWorkforcePeopleCSVHeaders(t *testing.T) {
	// phone_number is accepted, and any column order
	rows, err := ParseWorkforcePeopleCSV(strings.NewReader("phone_number,name,age\n08031234567,Ada L,30\n"))
	if err != nil || len(rows) != 1 || rows[0].Name != "Ada L" || rows[0].Phone != "08031234567" {
		t.Errorf("phone_number header / column order: %+v %v", rows, err)
	}
	for _, c := range []struct{ name, text, want string }{
		{"no age column", "name,phone\nAda,0803\n", "missing: age"},
		{"old user_id upload", "user_id\n1\n2\n", "missing: name, age, phone"},
		{"only a header", "name,age,phone\n", "no people"},
		{"empty file", "", "header row"},
	} {
		if _, err := ParseWorkforcePeopleCSV(strings.NewReader(c.text)); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: got %v, want %q", c.name, err, c.want)
		}
	}
}

func TestPersonRowAgeMustBeANumber(t *testing.T) {
	for _, age := range []string{"", "abc", "34.5", "-3", "0", "200"} {
		if _, err := (PersonRow{Row: 2, Name: "Ada L", AgeText: age, Phone: "08031234567"}).Details(); err == nil {
			t.Errorf("age %q should be refused", age)
		}
	}
}

func TestApplyPersonEdits(t *testing.T) {
	base := func() *workforceModel.Workforce {
		return &workforceModel.Workforce{ID: 5, Label: "KSF/SEC/LAG/0001", Name: "Ngozi Eze", Age: 34, PhoneNumber: "08031234567", DepartmentId: 3, LocationId: 4, IsActive: true}
	}

	w := base()
	edited, err := applyPersonEdits(w, map[string]interface{}{"name": "Ngozi Okafor", "age": float64(35), "phone_number": "0803 999 0000"})
	if err != nil || len(edited) != 3 || w.Name != "Ngozi Okafor" || w.Age != 35 || w.PhoneNumber != "08039990000" {
		t.Errorf("all three edits: %v %v %+v", edited, err, w)
	}

	// Only what really changed is reported; same values are not a change.
	w = base()
	edited, err = applyPersonEdits(w, map[string]interface{}{"name": "Ngozi Eze", "age": float64(36)})
	if err != nil || len(edited) != 1 || edited[0] != "age" {
		t.Errorf("only age changed: %v %v", edited, err)
	}

	// Things that are not the person's own details are ignored, never applied.
	w = base()
	edited, err = applyPersonEdits(w, map[string]interface{}{"label": "HACK/0001", "department_id": float64(99), "location_id": float64(99), "is_active": false})
	if err != nil || len(edited) != 0 || w.Label != "KSF/SEC/LAG/0001" || w.DepartmentId != 3 || w.LocationId != 4 || !w.IsActive {
		t.Errorf("label/department/branch/active must not be editable: %v %v %+v", edited, err, w)
	}

	// A bad value is refused and the record is left as it was.
	w = base()
	if _, err = applyPersonEdits(w, map[string]interface{}{"phone_number": "abc"}); err == nil {
		t.Error("a bad phone number must be refused")
	}
	if w.PhoneNumber != "08031234567" {
		t.Errorf("a refused edit changed the record: %+v", w)
	}
}
