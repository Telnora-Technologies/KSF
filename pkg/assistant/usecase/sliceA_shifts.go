package usecase

// Slice A, shifts: create a shift for one to three people, give a shift to someone else, and mark a
// shift completed. Nothing is deleted.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	shiftModel "github.com/ksf-service/pkg/shifts/model"
	shiftUsecase "github.com/ksf-service/pkg/shifts/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func admShiftTime(t time.Time) string { return t.In(timeutil.WAT).Format("2 Jan 15:04") }

// admShiftOptions lists shifts (soonest first, nothing that ended more than half a day ago) with the given statuses.
func admShiftOptions(statuses ...string) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		if !db.Migrator().HasTable("shifts") {
			return nil
		}
		var rows []struct {
			ID        uint
			StartTime time.Time
			EndTime   time.Time
			Status    string
			Firstname string
			Lastname  string
		}
		db.Raw(`SELECT s.id AS id, s.start_time AS start_time, s.end_time AS end_time, s.status AS status,
			u.firstname AS firstname, u.lastname AS lastname
			FROM shifts s LEFT JOIN users u ON u.id = s.assigned_personnel_id
			WHERE s.status IN ? ORDER BY s.start_time ASC LIMIT 300`, statuses).Scan(&rows)
		cut := time.Now().Add(-12 * time.Hour)
		out := []model.Option{}
		for _, r := range rows {
			if r.EndTime.Before(cut) || len(out) >= 25 {
				continue
			}
			who := strings.TrimSpace(r.Firstname + " " + r.Lastname)
			if who == "" {
				who = "nobody yet"
			}
			out = append(out, model.Option{
				Value: idText(r.ID),
				Label: fmt.Sprintf("%s: %s to %s (%s)", who, admShiftTime(r.StartTime), r.EndTime.In(timeutil.WAT).Format("15:04"), strings.ToLower(r.Status)),
			})
		}
		return out
	}
}

func admReadShift(db *gorm.DB, id string) (shiftModel.Shift, bool) {
	n, ok := num(id)
	if !ok {
		return shiftModel.Shift{}, false
	}
	var s shiftModel.Shift
	if err := db.First(&s, n).Error; err != nil {
		return shiftModel.Shift{}, false
	}
	return s, true
}

func admShiftWho(db *gorm.DB, s shiftModel.Shift) string {
	if s.AssignedPersonnelId == nil {
		return "nobody"
	}
	return admUserName(db, idText(*s.AssignedPersonnelId))
}

// ---------------------------------------------------------------- create shifts

func admShiftPeople(f fields) []string {
	var out []string
	seen := map[string]bool{}
	for _, k := range []string{"person", "person_b", "person_c"} {
		v := f[k]
		if v == "" || v == model.Skip || seen[v] {
			continue
		}
		seen[v] = true
		out = append(out, v)
	}
	return out
}

func admShiftWindow(f fields) (time.Time, time.Time, error) {
	endDay := f["date"]
	if e := f["end_date"]; e != "" && e != model.Skip {
		endDay = e
	}
	start, err := time.ParseInLocation("2006-01-02 15:04", f["date"]+" "+f["start_time"], timeutil.WAT)
	if err != nil {
		return time.Time{}, time.Time{}, errors.New("I could not read the start of the shift")
	}
	end, err := time.ParseInLocation("2006-01-02 15:04", endDay+" "+f["end_time"], timeutil.WAT)
	if err != nil {
		return time.Time{}, time.Time{}, errors.New("I could not read the end of the shift")
	}
	if !end.After(start) {
		return time.Time{}, time.Time{}, errors.New("the shift must end after it starts")
	}
	return start, end, nil
}

func admShiftCreateWarnings(db *gorm.DB, f fields) []string {
	start, end, err := admShiftWindow(f)
	if err != nil {
		return []string{err.Error()}
	}
	var out []string
	for _, p := range admShiftPeople(f) {
		uid, _ := num(p)
		if clash, err := shiftUsecase.CheckConflicts(uid, start, end); err == nil && len(clash) > 0 {
			out = append(out, fmt.Sprintf("%s already has a shift that overlaps (%s to %s). If you go ahead, nothing is created for anyone.",
				personName(db, p), admShiftTime(clash[0].StartTime), clash[0].EndTime.In(timeutil.WAT).Format("15:04")))
		}
	}
	if end.Sub(start) > 16*time.Hour {
		out = append(out, "This shift is longer than 16 hours.")
	}
	if op := f["operation"]; op != "" && op != model.Skip {
		if o, ok := readOperation(db, op); ok && (f["date"] < o.EventDate) {
			out = append(out, "The shift starts before the operation's date ("+prettyDate(o.EventDate)+").")
		}
	}
	return out
}

func init() {
	admRegister("adm-shift-create", admShiftCreateWarnings)
	flows = append(flows, flowDef{
		ID: "adm-shift-create", Title: "Create a shift for one or more people",
		Keywords: []string{"create shift", "create a shift", "new shift", "add shift", "add a shift", "schedule shift", "schedule a shift", "roster a shift", "shift for"},
		Fields: []fieldDef{
			{Key: "operation", Kind: model.KindChoice, Prompt: "Is the shift for an operation?", Optional: true, SkipLabel: "Not tied to an operation",
				Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled),
				Match:   opOptionsMany(opModel.OperationStatusActive, opModel.OperationStatusScheduled),
				Why:     "A shift can be linked to a running or scheduled operation so it counts in that operation's figures. It is optional."},
			{Key: "person", Kind: model.KindPerson, Prompt: "Who is the shift for? Type a name to search."},
			{Key: "person_b", Kind: model.KindPerson, Prompt: "Anyone else on the same shift? (optional)", Optional: true, SkipLabel: "That is everyone",
				Why: "One request can create the same shift for up to three people. If one of them already has a shift at that time, nobody gets one."},
			{Key: "person_c", Kind: model.KindPerson, Prompt: "And one more? (optional)", Optional: true, SkipLabel: "That is everyone",
				When: func(f fields) bool { return f["person_b"] != "" && f["person_b"] != model.Skip }},
			{Key: "date", Kind: model.KindDate, Prompt: "What day does the shift start? Type it (for example 12/10/2026) or tap a button.",
				Options: func(*gorm.DB, fields) []model.Option { return dateOptions() },
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					d, err := parseDate(v)
					if err != nil {
						return "", err
					}
					if err := opModel.ValidateEventDateNotPast(d); err != nil {
						return "", errors.New("A shift cannot start on a day that has already passed.")
					}
					return d, nil
				}},
			{Key: "start_time", Kind: model.KindTime, Prompt: "What time does it start? (Nigerian time, for example 8:00 am)", Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseTime(v) }},
			{Key: "end_date", Kind: model.KindDate, Prompt: "Does it end on the same day? If it runs past midnight, type the last date.", Optional: true, SkipLabel: "Same day",
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					d, err := parseDate(v)
					if err != nil {
						return "", err
					}
					if d < f["date"] {
						return "", errors.New("The shift cannot end before it starts.")
					}
					return d, nil
				}},
			{Key: "end_time", Kind: model.KindTime, Prompt: "What time does it end?",
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					t, err := parseTime(v)
					if err != nil {
						return "", err
					}
					sameDay := f["end_date"] == "" || f["end_date"] == model.Skip || f["end_date"] == f["date"]
					if sameDay && f["start_time"] != "" && t <= f["start_time"] {
						return "", errors.New("The end time must be after the start time. If it ends on a later day, start again and give the last date.")
					}
					return t, nil
				}},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			var names []string
			for _, p := range admShiftPeople(f) {
				names = append(names, personName(db, p))
			}
			when := prettyDate(f["date"]) + " " + f["start_time"] + " to " + f["end_time"]
			if e := f["end_date"]; e != "" && e != model.Skip && e != f["date"] {
				when = prettyDate(f["date"]) + " " + f["start_time"] + " to " + prettyDate(e) + " " + f["end_time"]
			}
			lines := []string{"Create a shift for " + joinNames(names) + ": " + when + " (Nigerian time)."}
			if op := f["operation"]; op != "" && op != model.Skip {
				lines = append(lines, "It is linked to "+opName(db, op)+".")
			}
			return append(lines, "Each person is told about their shift. It is created for all of them together or for none.")
		},
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{"I use the same batch function as the Shifts screen. It refuses the whole request if anyone already has an overlapping shift, so nobody is double-booked.", "A shift that ends exactly when the next starts is not an overlap."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			start, end, err := admShiftWindow(f)
			if err != nil {
				return result{}, err
			}
			people := admShiftPeople(f)
			if len(people) == 0 {
				return result{}, errors.New("no one was chosen for the shift")
			}
			req := shiftModel.BatchShiftRequest{StartTime: start, EndTime: end}
			for _, p := range people {
				uid, _ := num(p)
				if clash, err := shiftUsecase.CheckConflicts(uid, start, end); err == nil && len(clash) > 0 {
					return result{}, fmt.Errorf("%s already has a shift that overlaps; nothing was created", personName(db, p))
				}
				req.PersonnelIds = append(req.PersonnelIds, uid)
			}
			if op := f["operation"]; op != "" && op != model.Skip {
				o, ok := readOperation(db, op)
				if !ok || !admEditableStatus(o.Status) {
					return result{}, errors.New("that operation is not scheduled or running")
				}
				oid := o.ID
				req.OperationId = &oid
			}
			made, err := shiftUsecase.BatchCreateShifts(actor, req)
			if err != nil {
				return result{}, err
			}
			var names []string
			for _, p := range people {
				names = append(names, personName(db, p))
			}
			return result{Messages: []string{fmt.Sprintf("Done. %d shift(s) created for %s (%s to %s). They were told.", len(made), joinNames(names), admShiftTime(start), end.In(timeutil.WAT).Format("15:04"))}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			start, end, err := admShiftWindow(f)
			if err != nil {
				return []string{"Problem: " + err.Error()}
			}
			var out []string
			for _, p := range admShiftPeople(f) {
				uid, _ := num(p)
				var rows []shiftModel.Shift
				db.Where("assigned_personnel_id = ?", uid).Find(&rows)
				found := false
				for _, s := range rows {
					if s.StartTime.Equal(start) && s.EndTime.Equal(end) {
						found = true
					}
				}
				if !found {
					out = append(out, "Problem: I cannot find the new shift of "+personName(db, p)+".")
				} else {
					out = append(out, personName(db, p)+" has the shift "+admShiftTime(start)+" to "+end.In(timeutil.WAT).Format("15:04")+".")
				}
			}
			return out
		},
	})
}

// ---------------------------------------------------------------- give a shift to someone else

func init() {
	admRegister("adm-shift-reassign", func(db *gorm.DB, f fields) []string {
		s, ok := admReadShift(db, f["shift"])
		uid, _ := num(f["person"])
		if !ok || uid == 0 {
			return nil
		}
		var out []string
		if s.AssignedPersonnelId != nil && *s.AssignedPersonnelId == uid {
			out = append(out, personName(db, f["person"])+" already has this shift, so nothing will change.")
		}
		if clash, err := shiftUsecase.CheckConflicts(uid, s.StartTime, s.EndTime); err == nil && len(clash) > 0 {
			out = append(out, personName(db, f["person"])+" already has a shift that overlaps, so this will be refused.")
		}
		if s.AssignedPersonnelId != nil && *s.AssignedPersonnelId != uid {
			out = append(out, admShiftWho(db, s)+" is not told that the shift was taken from them. You may want to tell them.")
		}
		return out
	})
	flows = append(flows, flowDef{
		ID: "adm-shift-reassign", Title: "Give a shift to someone else",
		Keywords: []string{"reassign shift", "reassign a shift", "give shift to", "give the shift to", "move shift to", "move the shift to", "hand over shift", "swap shift", "change shift to", "transfer shift", "another person shift"},
		Fields: []fieldDef{
			{Key: "shift", Kind: model.KindChoice, Prompt: "Which shift?", Options: admShiftOptions(shiftModel.ShiftStatusUpcoming),
				Why: "Only shifts that have not started can be given to someone else."},
			{Key: "person", Kind: model.KindPerson, Prompt: "Who should take it? Type a name to search."},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			s, ok := admReadShift(db, f["shift"])
			lines := []string{}
			if ok {
				lines = append(lines, "Give the shift "+admShiftTime(s.StartTime)+" to "+s.EndTime.In(timeutil.WAT).Format("15:04")+" (now with "+admShiftWho(db, s)+") to "+personName(db, f["person"])+".")
			} else {
				lines = append(lines, "Give the shift to "+personName(db, f["person"])+".")
			}
			return append(lines, "The new person is told. The shift keeps its times.")
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			sid, _ := num(f["shift"])
			uid, _ := num(f["person"])
			s, ok := admReadShift(db, f["shift"])
			if !ok {
				return result{}, errors.New("I could not find that shift")
			}
			if s.Status != shiftModel.ShiftStatusUpcoming {
				return result{}, fmt.Errorf("that shift is %s, so it cannot be given to someone else", strings.ToLower(s.Status))
			}
			if s.AssignedPersonnelId != nil && *s.AssignedPersonnelId == uid {
				return result{}, fmt.Errorf("%s already has this shift", personName(db, f["person"]))
			}
			if _, err := shiftUsecase.AssignShiftToPersonnel(sid, uid, actor); err != nil {
				return result{}, err
			}
			return result{Messages: []string{"Done. The shift " + admShiftTime(s.StartTime) + " is now with " + personName(db, f["person"]) + ". They were told."}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			s, ok := admReadShift(db, f["shift"])
			uid, _ := num(f["person"])
			if !ok {
				return []string{"Problem: I cannot find that shift any more."}
			}
			if s.AssignedPersonnelId == nil || *s.AssignedPersonnelId != uid {
				return []string{"Problem: the shift is with " + admShiftWho(db, s) + ", not " + personName(db, f["person"]) + "."}
			}
			return []string{"The shift " + admShiftTime(s.StartTime) + " is with " + personName(db, f["person"]) + "."}
		},
	})
}

// ---------------------------------------------------------------- mark a shift completed

func init() {
	admRegister("adm-shift-complete", func(db *gorm.DB, f fields) []string {
		s, ok := admReadShift(db, f["shift"])
		if !ok {
			return nil
		}
		var out []string
		if s.Status == shiftModel.ShiftStatusUpcoming && s.StartTime.After(time.Now()) {
			out = append(out, "This shift has not started yet.")
		}
		if s.CheckOutTime == nil {
			out = append(out, admShiftWho(db, s)+" never checked out of it, so their check-out is recorded as now.")
		}
		return out
	})
	flows = append(flows, flowDef{
		ID: "adm-shift-complete", Title: "Mark a shift as completed",
		Keywords: []string{"complete shift", "complete a shift", "complete the shift", "mark shift complete", "mark shift as complete", "mark shift completed", "mark the shift complete", "end shift", "end a shift", "close shift", "shift is done"},
		Fields: []fieldDef{
			{Key: "shift", Kind: model.KindChoice, Prompt: "Which shift?",
				Options: admShiftOptions(shiftModel.ShiftStatusUpcoming, shiftModel.ShiftStatusActive, shiftModel.ShiftStatusMissedCheckIn),
				Why:     "Completing a shift is an Admin override: it closes the shift even if the person did not check out."},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			s, ok := admReadShift(db, f["shift"])
			if !ok {
				return []string{"Mark the shift as completed."}
			}
			return []string{"Mark the shift of " + admShiftWho(db, s) + " (" + admShiftTime(s.StartTime) + " to " + s.EndTime.In(timeutil.WAT).Format("15:04") + ") as completed.",
				"If they never checked out, their check-out is recorded as now. Nobody is notified."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			sid, _ := num(f["shift"])
			s, ok := admReadShift(db, f["shift"])
			if !ok {
				return result{}, errors.New("I could not find that shift")
			}
			if s.Status == shiftModel.ShiftStatusCompleted || s.Status == shiftModel.ShiftStatusCancelled {
				return result{}, fmt.Errorf("that shift is already %s", strings.ToLower(s.Status))
			}
			if _, err := shiftUsecase.CompleteShift(sid, actor); err != nil {
				return result{}, err
			}
			return result{Messages: []string{"Done. The shift of " + admShiftWho(db, s) + " (" + admShiftTime(s.StartTime) + ") is marked completed."}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			s, ok := admReadShift(db, f["shift"])
			if !ok {
				return []string{"Problem: I cannot find that shift any more."}
			}
			if s.Status != shiftModel.ShiftStatusCompleted {
				return []string{"Problem: the shift shows as " + strings.ToLower(s.Status) + ", not completed."}
			}
			return []string{"The shift shows as completed."}
		},
	})
}
