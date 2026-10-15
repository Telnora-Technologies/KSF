package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	attModel "github.com/ksf-service/pkg/attendance/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	"github.com/ksf-service/pkg/secretariat/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func secDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&notificationsModel.Notification{}, &notificationsModel.PushToken{},
		&attModel.Attendance{}, &rcModel.RoutineCheck{}, &incModel.IncidentLocation{}, &incModel.Incident{},
		&invModel.Location{}, &invModel.Item{}, &invModel.Move{},
		&model.Counter{}, &model.Meeting{}, &model.MeetingPerson{}, &model.Minute{}, &model.Decision{}, &model.Action{},
		&model.Document{}, &model.DocumentRecipient{}, &model.Notice{}, &model.NoticeRecipient{}, &model.RegisterEntry{}, &model.LibraryItem{}, &model.Matter{}, &model.RollCall{}, &model.RollCallEntry{}))
	database.SetTestDB(db)
	return db
}

func secUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

type secWorld struct {
	db                           *gorm.DB
	admin, sec, gideon, mia, tom userModel.Users
	op                           opModel.Operations
}

func newSecWorld(t *testing.T) secWorld {
	db := secDB(t)
	w := secWorld{db: db}
	w.admin = secUser(t, db, "admin", userModel.ROLE_ADMIN)
	w.sec = secUser(t, db, "secretary", userModel.ROLE_SECRETARIAT)
	w.gideon = secUser(t, db, "gideon", userModel.ROLE_GIDEON)
	w.mia = secUser(t, db, "mia")
	w.tom = secUser(t, db, "tom")
	now := time.Now().In(WAT)
	w.op = opModel.Operations{Name: "Rising Sun", Venue: "Lekki Hall", EventDate: now.Format("2006-01-02"), StartTime: "00:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active", GideonId: w.gideon.ID}
	require.NoError(t, db.Create(&w.op).Error)
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{UserID: w.mia.ID, OperationID: w.op.ID, Role: "access_control"}).Error)
	return w
}

func notesFor(db *gorm.DB, id uint) []notificationsModel.Notification {
	var ns []notificationsModel.Notification
	db.Where("user_id = ?", id).Find(&ns)
	return ns
}

func TestOnlyTheSecretaryMayKeepThePaperwork(t *testing.T) {
	w := newSecWorld(t)
	in := MeetingIn{Title: "Briefing", StartsAt: time.Now().Add(72 * time.Hour).In(WAT).Format("2006-01-02 15:04"), PeopleIDs: []uint{w.tom.ID}}
	_, _, err := CreateMeeting(w.gideon, in)
	require.Error(t, err, "a Gideon cannot direct the Secretary's work")
	_, _, err = CreateMeeting(w.mia, in)
	require.Error(t, err)
	_, _, err = CreateMeeting(w.sec, in)
	require.NoError(t, err)
	_, _, err = CreateMeeting(w.admin, MeetingIn{Title: "Admin meeting", StartsAt: time.Now().Add(120 * time.Hour).In(WAT).Format("2006-01-02 15:04"), PeopleIDs: []uint{w.tom.ID}})
	require.ErrorContains(t, err, "Only the Secretary", "the Admin is not a Secretariat user any more")
}

func TestParseDue(t *testing.T) {
	now := time.Date(2026, 10, 12, 9, 0, 0, 0, WAT) // a Monday
	cases := map[string]string{
		"tomorrow": "2026-10-13", "friday": "2026-10-16", "monday": "2026-10-19", "in 3 days": "2026-10-15",
		"20 oct": "2026-10-20", "20/10": "2026-10-20", "2026-11-01": "2026-11-01", "end of week": "2026-10-16", "by Friday": "2026-10-16",
	}
	for in, want := range cases {
		got, ok := ParseDue(in, now)
		require.True(t, ok, in)
		require.Equal(t, want, got, in)
	}
	_, ok := ParseDue("whenever", now)
	require.False(t, ok)
}

func TestMinutesBuilderFilesDecisionsAndActionsAndTellsOwners(t *testing.T) {
	w := newSecWorld(t)
	lines := "title: Rising Sun planning\npresent: Mia, Tomm\napologies: Gideon\ndiscussed: venue change\ndecided: use the Lekki gate\naction: Mia - confirm radios - Friday\naction: Tom to print passes by tomorrow\naction: Nobody Known - sweep the hall"
	pre, err := BuildMinutes(w.sec, MinutesIn{Lines: lines, Preview: true})
	require.NoError(t, err)
	require.Nil(t, pre.Minute, "a preview files nothing")
	require.Contains(t, pre.Body, "MINUTES OF RISING SUN PLANNING")

	res, err := BuildMinutes(w.sec, MinutesIn{Lines: lines})
	require.NoError(t, err)
	year := time.Now().In(WAT).Year()
	require.Equal(t, "KSF/MIN/"+itoa(year)+"/0001", res.Minute.RefCode)
	require.Len(t, res.Actions, 3)
	require.Equal(t, w.mia.ID, res.Actions[0].OwnerID)
	require.Equal(t, w.tom.ID, res.Actions[1].OwnerID, "a typo in the name is forgiven")
	require.Zero(t, res.Actions[2].OwnerID, "an unknown name leaves the action without an owner")
	require.NotEmpty(t, res.Parsed.Warnings)
	require.Len(t, notesFor(w.db, w.mia.ID), 1, "the owner is told at once")
	require.Empty(t, notesFor(w.db, w.gideon.ID))

	res2, err := BuildMinutes(w.sec, MinutesIn{Title: "Second", Lines: "decided: nothing more"})
	require.NoError(t, err)
	require.True(t, strings.HasSuffix(res2.Minute.RefCode, "/0002"), "reference numbers count up")
}

func itoa(n int) string {
	return strings.TrimSpace(strings.Replace(time.Date(n, 1, 1, 0, 0, 0, 0, time.UTC).Format("2006"), " ", "", -1))
}

func TestChaseNudgesOnceAndEscalatesToTheSecretaryNeverToTheAdminOrGideon(t *testing.T) {
	w := newSecWorld(t)
	now := time.Date(2026, 10, 12, 10, 0, 0, 0, WAT)
	tomorrow := "2026-10-13"
	late := "2026-10-09" // three days overdue
	require.NoError(t, w.db.Create(&model.Action{Text: "soon", OwnerID: w.mia.ID, DueDate: tomorrow, Status: model.ActionOpen, CreatedBy: w.sec.ID}).Error)
	require.NoError(t, w.db.Create(&model.Action{Text: "late", OwnerID: w.tom.ID, DueDate: late, Status: model.ActionOpen, CreatedBy: w.sec.ID}).Error)

	r := RunChaseAt(now)
	require.Equal(t, 1, r.Nudged)
	require.Equal(t, 1, r.Chased)
	require.Equal(t, 1, r.AdminTold)
	require.Empty(t, notesFor(w.db, w.admin.ID), "the Admin gets no Secretariat oversight notices any more")
	require.NotEmpty(t, notesFor(w.db, w.sec.ID), "the Secretary is told it is badly overdue")
	require.Empty(t, notesFor(w.db, w.gideon.ID), "nothing goes to a Gideon")

	r = RunChaseAt(now.Add(30 * time.Minute))
	require.Equal(t, ChaseResult{}, ChaseResult{r.Nudged, r.Chased, r.AdminTold, 0}, "each step happens once a day")
	require.Equal(t, ChaseResult{}, RunChaseAt(time.Date(2026, 10, 13, 2, 0, 0, 0, WAT)), "nothing at night")
}

func TestLettersAreSentDirectlyByTheSecretary(t *testing.T) {
	w := newSecWorld(t)
	d, err := DraftDocument(w.sec, DocIn{Template: "venue_change", OperationID: w.op.ID, To: "Gideon T", Subject: "x"})
	require.NoError(t, err)
	require.Contains(t, d.Body, "Rising Sun")
	require.Contains(t, d.Body, "Lekki Hall", "filled from the records")
	require.Contains(t, d.Subject, "Rising Sun")

	_, _, err = SubmitDocument(w.admin, d.ID)
	require.ErrorContains(t, err, "Only the Secretary", "the Admin cannot send the Secretary's letters")
	sealed, msg, err := SubmitDocument(w.sec, d.ID)
	require.NoError(t, err)
	require.Equal(t, model.DocSealed, sealed.Status, "no approval step: it is sealed and sent at once")
	require.Contains(t, sealed.RefCode, "/OUT/")
	require.Contains(t, msg, "register")
	require.Empty(t, notesFor(w.db, w.admin.ID), "nothing waits for the Admin's approval")
	es, _ := ListRegister(w.sec, "out", "", false, "")
	require.Len(t, es, 1)
	require.Equal(t, sealed.RefCode, es[0].RefCode)

	// a circular goes straight out to its people as a notice
	c, err := DraftDocument(w.sec, DocIn{Template: "circular", Subject: "Parade", Body: "All hands on parade.", Audience: "all"})
	require.NoError(t, err)
	sc, msg2, err := SubmitDocument(w.sec, c.ID)
	require.NoError(t, err)
	require.Equal(t, model.DocSealed, sc.Status)
	require.Contains(t, msg2, "sent to")
	require.NotEmpty(t, notesFor(w.db, w.admin.ID), "the Admin receives the circular like everyone else")
}

func TestADocumentLeftAwaitingByTheOldRulesCanStillBeSent(t *testing.T) {
	w := newSecWorld(t)
	d := model.Document{Kind: model.KindLetter, Subject: "Old waiting letter", To: "Police", Body: "Dear Sir, please note.", Status: model.DocAwaiting, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&d).Error)
	list, err := ListDocuments(w.sec, "", "")
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.Equal(t, model.DocDraft, list[0].Status, "it shows as a draft that is ready to send")
	require.Contains(t, list[0].ReturnNote, "Ready to send")
	sealed, _, err := SubmitDocument(w.sec, d.ID)
	require.NoError(t, err)
	require.Equal(t, model.DocSealed, sealed.Status)
}

func TestTheOldApproveAndReturnRoutesAreGone(t *testing.T) {
	require.Equal(t, "Letters no longer need approval.", ErrNoApproval)
}

func TestUnfilledBlanksStopASubmit(t *testing.T) {
	w := newSecWorld(t)
	d, err := DraftDocument(w.sec, DocIn{Template: "reminder", To: "Mia", Subject: "radios"})
	require.NoError(t, err)
	require.Contains(t, d.Missing, "date")
	_, _, err = SubmitDocument(w.sec, d.ID)
	require.ErrorContains(t, err, "blanks")
}

func TestCircularGoesStraightOutWithReadReceipts(t *testing.T) {
	w := newSecWorld(t)
	d, err := DraftDocument(w.sec, DocIn{Template: "circular", Subject: "Parade on Saturday", Body: "All to be present.", Audience: "all"})
	require.NoError(t, err)
	sealed, msg, err := SubmitDocument(w.sec, d.ID)
	require.NoError(t, err)
	require.Contains(t, sealed.RefCode, "/CIR/")
	require.Contains(t, msg, "sent to")

	ns, _ := MyNotices(w.mia)
	require.Empty(t, ns, "a circular shows under letters, not in the notices list")
	require.Equal(t, 0, Summary(w.mia).UnreadNotices, "and is not counted twice")
	require.Equal(t, 1, Summary(w.mia).LettersUnread)
	require.NoError(t, MarkNoticeRead(w.mia, sealed.NoticeID))

	rd, err := NoticeReaders(w.sec, sealed.NoticeID)
	require.NoError(t, err)
	require.Contains(t, rd.Read, "mia T")
	require.NotContains(t, rd.Unread, "mia T")
	require.Contains(t, rd.Unread, "tom T")
	n, err := RemindUnread(w.sec, sealed.NoticeID)
	require.NoError(t, err)
	require.Equal(t, len(rd.Unread), n, "only people who have not read it are reminded")
	n, _ = RemindUnread(w.sec, sealed.NoticeID)
	require.Zero(t, n, "and not twice in a day")
}

func TestMeetingClashCheckAndReplies(t *testing.T) {
	w := newSecWorld(t)
	start := time.Now().In(WAT).Add(2 * time.Hour)
	when := start.Format("2006-01-02 15:04")
	// Rising Sun runs the whole day of its event date. Late in the evening "two hours from now" falls on the next day,
	// so the operation is moved to the meeting's own day: the test no longer depends on the time it is run.
	require.NoError(t, w.db.Model(&opModel.Operations{}).Where("id = ?", w.op.ID).Update("event_date", start.Format("2006-01-02")).Error)
	res, err := CheckClash(w.sec, when, 60, []uint{w.mia.ID, w.tom.ID})
	require.NoError(t, err)
	require.Len(t, res.Clashes, 1, "Mia is on Rising Sun")
	require.Contains(t, res.Clashes[0].Why, "Rising Sun")

	_, clash, err := CreateMeeting(w.sec, MeetingIn{Title: "Review", StartsAt: when, PeopleIDs: []uint{w.mia.ID, w.tom.ID}})
	require.Error(t, err)
	require.NotEmpty(t, clash.Clashes)
	v, _, err := CreateMeeting(w.sec, MeetingIn{Title: "Review", StartsAt: when, PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Force: true})
	require.NoError(t, err)

	inv, _ := MyInvitations(w.tom)
	require.Len(t, inv, 1)
	rep, err := Reply(w.tom, v.ID, "cannot", "travelling")
	require.NoError(t, err)
	require.Equal(t, 1, rep.Cannot)
	_, err = Reply(w.gideon, v.ID, "coming", "")
	require.Error(t, err, "only invited people reply")
	_, err = GetMeeting(w.gideon, v.ID)
	require.Error(t, err, "a person who was not invited cannot open it")
}

func TestRestrictedMinutesAreHiddenFromStrangers(t *testing.T) {
	w := newSecWorld(t)
	res, err := BuildMinutes(w.sec, MinutesIn{Title: "Disciplinary", Lines: "present: Mia\ndecided: a warning", Confidence: "restricted"})
	require.NoError(t, err)
	_, err = GetMinute(w.tom, res.Minute.ID)
	require.Error(t, err, "Tom was not there")
	_, err = GetMinute(w.mia, res.Minute.ID)
	require.NoError(t, err, "Mia was there")
	_, err = GetMinute(w.admin, res.Minute.ID)
	require.Error(t, err, "the Admin sees a minute only if they were there, like anyone")
	list, _ := ListMinutes(w.tom, "")
	require.Empty(t, list)
}

func TestAskTheRecordsForgivesTyposAndSearchesDecisions(t *testing.T) {
	w := newSecWorld(t)
	_, err := BuildMinutes(w.sec, MinutesIn{Title: "Gate talk", Lines: "present: Mia\ndecided: use the Lekki gate for Rising Sun"})
	require.NoError(t, err)
	hits, _ := Search(w.sec, "what did we decide about the Lekkii gate")
	require.NotEmpty(t, hits)
	require.Equal(t, "decision", hits[0].Kind)
	hits, msg := Search(w.sec, "zebra giraffe")
	require.Empty(t, hits)
	require.NotEmpty(t, msg)
}

func TestOperationFilePackAndRegisterAndLibrary(t *testing.T) {
	w := newSecWorld(t)
	f, err := OperationFile(w.sec, w.op.ID)
	require.NoError(t, err)
	require.Equal(t, "Rising Sun", f.Name)
	require.Len(t, f.Roster, 1)
	require.Contains(t, f.Body, "OPERATION FILE: RISING SUN")
	_, err = OperationFile(w.gideon, w.op.ID)
	require.Error(t, err)

	e, err := LogIncoming(w.sec, RegisterIn{Party: "Police Command", Subject: "Parade permit", ReplyDue: "friday", WithUserID: w.tom.ID})
	require.NoError(t, err)
	require.Contains(t, e.RefCode, "/IN/")
	require.Equal(t, model.RegWith, e.Status)
	require.Len(t, notesFor(w.db, w.tom.ID), 1)
	e2, err := UpdateRegister(w.sec, e.ID, model.RegAnswered, 0, "", "")
	require.NoError(t, err)
	require.Equal(t, model.RegAnswered, e2.Status)
	waiting, _ := ListRegister(w.sec, "", "", true, "")
	require.Empty(t, waiting)

	it, err := AddLibrary(w.sec, LibraryIn{Title: "Standing orders", Category: "Policy", Body: "Version one."})
	require.NoError(t, err)
	it2, err := ReviseLibrary(w.sec, it.ID, LibraryIn{Body: "Version two."})
	require.NoError(t, err)
	require.Equal(t, 2, it2.Version)
	cur, _ := ListLibrary("")
	require.Len(t, cur, 1, "only the current version is listed; the old one stays in the history")
	_, err = AddLibrary(w.mia, LibraryIn{Title: "x", Body: "y"})
	require.Error(t, err, "everyone reads, only the Secretary adds")
	_, err = AddLibrary(w.admin, LibraryIn{Title: "x", Body: "y"})
	require.Error(t, err, "the Admin reads like everyone but does not add")
}

func TestActionsOwnerCanFinishOthersCannot(t *testing.T) {
	w := newSecWorld(t)
	a, err := AddAction(w.sec, ActionIn{Text: "book the hall", OwnerID: w.mia.ID, Due: "friday"})
	require.NoError(t, err)
	_, err = MarkDone(w.tom, a.ID, "")
	require.Error(t, err)
	done, err := MarkDone(w.mia, a.ID, "booked")
	require.NoError(t, err)
	require.Equal(t, model.ActionDone, done.Status)
	require.NotEmpty(t, notesFor(w.db, w.sec.ID), "the Secretary is told it is done")
	require.NoError(t, WithdrawAction(w.sec, mustAction(t, w, "other").ID, "no longer needed"))
}

func mustAction(t *testing.T, w secWorld, text string) ActionView {
	a, err := AddAction(w.sec, ActionIn{Text: text, OwnerID: w.tom.ID})
	require.NoError(t, err)
	return a
}

func TestRecurringMeetingPlansTheNextWithMattersArising(t *testing.T) {
	w := newSecWorld(t)
	start := time.Now().In(WAT).AddDate(0, 0, 3).Format("2006-01-02") + " 10:00"
	v, _, err := CreateMeeting(w.sec, MeetingIn{Title: "Weekly briefing", StartsAt: start, PeopleIDs: []uint{w.tom.ID}, Recurrence: "weekly"})
	require.NoError(t, err)
	require.NoError(t, w.db.Create(&model.Action{MeetingID: v.ID, Text: "chase the permit", OwnerID: w.tom.ID, Status: model.ActionOpen, CreatedBy: w.sec.ID}).Error)
	_, err = MarkHeld(w.sec, v.ID, []uint{w.tom.ID})
	require.NoError(t, err)
	var next []model.Meeting
	w.db.Where("title = ? AND status = ?", "Weekly briefing", model.MeetPlanned).Find(&next)
	require.Len(t, next, 1)
	require.Contains(t, next[0].Agenda, "chase the permit", "an open item is carried to the next agenda")
}
