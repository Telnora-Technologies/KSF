package usecase

// Slice C helpers: shared by the extra Secretariat (sec2-...) and Inventory (inv2-...) flows.
// Nothing here changes an existing file: the flows are appended in init(), and the sentence rules are put in
// front of the intent list so the older, broader keywords ("minutes", "meeting") do not steal them.

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// scIsAdminID says whether the account with this id holds the Admin role (read from the database, because the
// option lists only know the actor's id).
func scIsAdminID(db *gorm.DB, id uint) bool {
	if id == 0 {
		return false
	}
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", id, string(userModel.ROLE_ADMIN)).Count(&n)
	return n > 0
}

// scHidden says whether a record marked "admin only" must stay out of this person's choices: only the person who
// made it sees it here (the Admin gets no exemption any more; the server also lets the named people open it).
func scHidden(db *gorm.DB, f fields, conf string, createdBy uint) bool {
	if conf != secModel.ConfAdminOnly {
		return false
	}
	id := actorOf(f).ID
	return id != createdBy
}

func scReasonField(prompt, why string) fieldDef {
	return fieldDef{Key: "reason", Kind: model.KindText, Prompt: prompt, Check: checkName(250, "reason"), Why: why}
}

func scCount(n int, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

func scShort(s string, n int) string { return shortText(strings.TrimSpace(s), n) }

func scDay(t time.Time) string { return whenText(t) }

// ---------------------------------------------------------------- Secretariat option lists

func scMeetingOptions(db *gorm.DB, f fields, where string, args ...interface{}) []model.Option {
	var ms []secModel.Meeting
	db.Where(where, args...).Order("starts_at DESC").Limit(15).Find(&ms)
	out := make([]model.Option, 0, len(ms))
	for _, m := range ms {
		if scHidden(db, f, m.Confidential, m.CreatedBy) {
			continue
		}
		out = append(out, model.Option{Value: idText(m.ID), Label: fmt.Sprintf("%s (%s)", m.Title, scDay(m.StartsAt))})
	}
	return out
}

func scPlannedMeetingOptions(db *gorm.DB, f fields) []model.Option {
	return scMeetingOptions(db, f, "status = ? AND starts_at > ?", secModel.MeetPlanned, time.Now().AddDate(0, 0, -30))
}

func scHeldCandidateOptions(db *gorm.DB, f fields) []model.Option {
	return scMeetingOptions(db, f, "status = ? AND starts_at > ? AND starts_at < ?", secModel.MeetPlanned, time.Now().AddDate(0, 0, -60), time.Now().Add(12*time.Hour))
}

func scAnyMeetingOptions(db *gorm.DB, f fields) []model.Option {
	return scMeetingOptions(db, f, "status <> ? AND starts_at > ?", secModel.MeetCancelled, time.Now().AddDate(0, 0, -60))
}

func scFiledMinuteOptions(db *gorm.DB, f fields) []model.Option {
	var ms []secModel.Minute
	db.Where("status = ?", secModel.StatusFiled).Order("created_at DESC").Limit(15).Find(&ms)
	out := make([]model.Option, 0, len(ms))
	for _, m := range ms {
		if scHidden(db, f, m.Confidential, m.CreatedBy) {
			continue
		}
		out = append(out, model.Option{Value: idText(m.ID), Label: fmt.Sprintf("%s: %s", m.RefCode, scShort(m.Title, 50))})
	}
	return out
}

func scRegisterOptions(db *gorm.DB, f fields) []model.Option {
	var es []secModel.RegisterEntry
	db.Where("withdrawn = ''").Order("created_at DESC").Limit(20).Find(&es)
	out := make([]model.Option, 0, len(es))
	for _, e := range es {
		if scHidden(db, f, e.Confidential, e.CreatedBy) {
			continue
		}
		out = append(out, model.Option{Value: idText(e.ID), Label: fmt.Sprintf("%s, %s: %s (%s)", e.RefCode, scShort(e.Party, 30), scShort(e.Subject, 40), e.Status)})
	}
	return out
}

func scDocOptions(db *gorm.DB, f fields, statuses ...string) []model.Option {
	var ds []secModel.Document
	db.Where("status IN ?", statuses).Order("created_at DESC").Limit(15).Find(&ds)
	out := make([]model.Option, 0, len(ds))
	for _, d := range ds {
		if scHidden(db, f, d.Confidential, d.CreatedBy) {
			continue
		}
		out = append(out, model.Option{Value: idText(d.ID), Label: fmt.Sprintf("%s: %s (%s)", d.Kind, scShort(d.Subject, 50), d.Status)})
	}
	return out
}

func scWithdrawableDocOptions(db *gorm.DB, f fields) []model.Option {
	return scDocOptions(db, f, secModel.DocDraft)
}

func scDraftOptions(db *gorm.DB, f fields) []model.Option {
	return scDocOptions(db, f, secModel.DocDraft)
}

func scOpenMatterOptions(db *gorm.DB, f fields) []model.Option {
	var ms []secModel.Matter
	db.Where("status = ?", secModel.MatterOpen).Order("updated_at DESC").Limit(15).Find(&ms)
	out := make([]model.Option, 0, len(ms))
	for _, m := range ms {
		out = append(out, model.Option{Value: idText(m.ID), Label: m.Title})
	}
	return out
}

func scLibraryOptions(db *gorm.DB, f fields) []model.Option {
	var its []secModel.LibraryItem
	db.Where("active = ?", true).Order("category, title").Limit(25).Find(&its)
	out := make([]model.Option, 0, len(its))
	for _, it := range its {
		out = append(out, model.Option{Value: idText(it.ID), Label: fmt.Sprintf("%s (version %d)", it.Title, it.Version)})
	}
	return out
}

func scClosedRollOptions(db *gorm.DB, f fields) []model.Option {
	var rcs []secModel.RollCall
	db.Where("status = ?", secModel.RollClosed).Order("created_at DESC").Limit(10).Find(&rcs)
	out := make([]model.Option, 0, len(rcs))
	for _, rc := range rcs {
		out = append(out, model.Option{Value: idText(rc.ID), Label: fmt.Sprintf("%s (%s)", rc.Title, prettyDate(rc.Day))})
	}
	return out
}

// scRemovableEntryOptions: the people on the chosen OPEN roll call who did not check in on their phone
// (a phone check-in cannot be taken off, only marked absent).
func scRemovableEntryOptions(db *gorm.DB, f fields) []model.Option {
	var es []secModel.RollCallEntry
	db.Scopes(secModel.NotRemoved).Where("roll_call_id = ? AND source <> ?", secIDOf(f, "call"), "checkin").Order("id").Limit(30).Find(&es)
	out := make([]model.Option, 0, len(es))
	for _, e := range es {
		out = append(out, model.Option{Value: idText(e.ID), Label: fmt.Sprintf("%s (%s)", scEntryName(db, e), e.Status)})
	}
	return out
}

func scEntryName(db *gorm.DB, e secModel.RollCallEntry) string {
	if e.UserID != 0 {
		return personName(db, idText(e.UserID))
	}
	return e.GuestName + " (guest)"
}

var scBracketRe = regexp.MustCompile(`\[[a-z_]+\]`)

// scPeopleOf lists the invited accounts of a meeting (guests without an account are not in it).
func scPeopleOf(db *gorm.DB, meetingID uint) []secModel.MeetingPerson {
	var ps []secModel.MeetingPerson
	db.Where("meeting_id = ? AND user_id <> 0", meetingID).Find(&ps)
	return ps
}

// scRecordOptions are the choices for "which record?" when linking to a matter, by the kind chosen.
func scRecordOptions(db *gorm.DB, f fields) []model.Option {
	switch f["kind"] {
	case "meeting":
		return scMeetingOptions(db, f, "status <> ? AND starts_at > ?", secModel.MeetCancelled, time.Now().AddDate(0, 0, -90))
	case "action":
		return openActionOptions(db, "")
	case "document":
		return scDocOptions(db, f, secModel.DocDraft, secModel.DocSealed)
	case "register":
		return scRegisterOptions(db, f)
	}
	return nil
}

var scMatterTables = map[string]string{"meeting": "sec_meetings", "action": "sec_actions", "document": "sec_documents", "register": "sec_register"}

func scKindWords(kind string) string {
	switch kind {
	case "meeting":
		return "meeting"
	case "action":
		return "action"
	case "document":
		return "letter"
	case "register":
		return "register entry"
	}
	return "record"
}
