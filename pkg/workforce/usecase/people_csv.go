package usecase

import (
	"encoding/csv"
	"fmt"
	"io"
	"strconv"
	"strings"

	workforceModel "github.com/ksf-service/pkg/workforce/model"
)

// maxPeopleRows keeps one upload to a size the background job finishes in
// reasonable time.
const maxPeopleRows = 2000

// PersonRow is one line of the uploaded spreadsheet, exactly as typed. It is
// checked (and turned into PersonDetails) when the ID is issued, so a bad row
// fails on its own with a message and does not stop the others.
type PersonRow struct {
	Row     int // spreadsheet row number (the header is row 1)
	Name    string
	AgeText string
	Phone   string
}

// Details converts the typed row into person details, or explains why it cannot.
func (r PersonRow) Details() (workforceModel.PersonDetails, error) {
	ageText := strings.TrimSpace(r.AgeText)
	if ageText == "" {
		return workforceModel.PersonDetails{}, fmt.Errorf("Age is required.")
	}
	age, err := strconv.ParseUint(ageText, 10, 32)
	if err != nil {
		return workforceModel.PersonDetails{}, fmt.Errorf("Age must be a whole number, not %q.", ageText)
	}
	return workforceModel.PersonDetails{Name: r.Name, Age: uint(age), PhoneNumber: r.Phone}.Validated()
}

// ParseWorkforcePeopleCSV reads a spreadsheet of outside people. It needs the
// columns name, age and phone (phone_number is accepted too), in any order;
// other columns are ignored. Blank lines are skipped.
func ParseWorkforcePeopleCSV(r io.Reader) ([]PersonRow, error) {
	reader := csv.NewReader(r)
	reader.FieldsPerRecord = -1 // a short or long row is that row's problem, not the file's
	headers, err := reader.Read()
	if err != nil {
		return nil, fmt.Errorf("could not read the header row: %w", err)
	}
	col := map[string]int{}
	for i, h := range headers {
		// Excel's "CSV UTF-8" puts an invisible byte-order mark before the first header.
		h = strings.TrimPrefix(h, "\xef\xbb\xbf")
		col[strings.ToLower(strings.TrimSpace(h))] = i
	}
	phoneCol, hasPhone := col["phone"]
	if !hasPhone {
		phoneCol, hasPhone = col["phone_number"]
	}
	nameCol, hasName := col["name"]
	ageCol, hasAge := col["age"]
	var missing []string
	if !hasName {
		missing = append(missing, "name")
	}
	if !hasAge {
		missing = append(missing, "age")
	}
	if !hasPhone {
		missing = append(missing, "phone")
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("the first row must have the columns name, age and phone; missing: %s", strings.Join(missing, ", "))
	}

	get := func(rec []string, i int) string {
		if i < len(rec) {
			return strings.TrimSpace(rec[i])
		}
		return ""
	}
	var rows []PersonRow
	for {
		rec, err := reader.Read()
		if err == io.EOF {
			break
		}
		// The line in the file, so a message about "row 7" matches what the person
		// sees in their spreadsheet (the reader itself skips empty lines).
		line, _ := reader.FieldPos(0)
		if err != nil {
			return nil, fmt.Errorf("could not read line %d: %w", line, err)
		}
		row := PersonRow{Row: line, Name: get(rec, nameCol), AgeText: get(rec, ageCol), Phone: get(rec, phoneCol)}
		if row.Name == "" && row.AgeText == "" && row.Phone == "" {
			continue // blank line
		}
		rows = append(rows, row)
		if len(rows) > maxPeopleRows {
			return nil, fmt.Errorf("too many rows: upload at most %d people at a time", maxPeopleRows)
		}
	}
	if len(rows) == 0 {
		return nil, fmt.Errorf("the spreadsheet has no people in it")
	}
	return rows, nil
}
