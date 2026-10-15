package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/secretariat/usecase"
	req "github.com/ksf-service/utils/http"
)

func fail(w http.ResponseWriter, err error) {
	req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
}

func ok(w http.ResponseWriter, data interface{}, msg string) {
	req.SendSuccessResponse(w, true, data, msg, http.StatusOK)
}

func created(w http.ResponseWriter, data interface{}, msg string) {
	req.SendSuccessResponse(w, true, data, msg, http.StatusCreated)
}

func idParam(w http.ResponseWriter, r *http.Request) (uint, bool) {
	n, err := strconv.ParseUint(mux.Vars(r)["id"], 10, 64)
	if err != nil || n == 0 {
		req.SendSuccessResponse(w, false, nil, "Invalid id", http.StatusBadRequest)
		return 0, false
	}
	return uint(n), true
}

func body(w http.ResponseWriter, r *http.Request, into interface{}) bool {
	if err := req.GetRequestBody(r, into); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return false
	}
	return true
}

func qint(r *http.Request, key string) uint {
	n, _ := strconv.ParseUint(r.URL.Query().Get(key), 10, 64)
	return uint(n)
}

// ---- meetings

func ListMeetings(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListMeetings(req.GetLoggedInUser(r), r.URL.Query().Get("scope"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Meetings retrieved")
}

func CreateMeeting(w http.ResponseWriter, r *http.Request) {
	var b usecase.MeetingIn
	if !body(w, r, &b) {
		return
	}
	v, clash, err := usecase.CreateMeeting(req.GetLoggedInUser(r), b)
	if err != nil {
		// A clash is not a server error: the answer carries the clash list and a suggested time.
		req.SendSuccessResponse(w, false, clash, err.Error(), http.StatusBadRequest)
		return
	}
	created(w, map[string]interface{}{"meeting": v, "clash": clash}, "Meeting planned and the people were invited")
}

func CheckClash(w http.ResponseWriter, r *http.Request) {
	var b usecase.MeetingIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CheckClash(req.GetLoggedInUser(r), b.StartsAt, b.DurationM, b.PeopleIDs)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Checked")
}

func MarkHeld(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		PresentIDs []uint `json:"present_ids"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkHeld(req.GetLoggedInUser(r), id, b.PresentIDs)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Marked as held")
}

func CancelMeeting(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Reason string `json:"reason"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.CancelMeeting(req.GetLoggedInUser(r), id, b.Reason)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Meeting cancelled and the people were told")
}

func GetMeeting(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetMeeting(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Meeting retrieved")
}

func MyInvitations(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MyInvitations(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Invitations retrieved")
}

func Reply(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Reply  string `json:"reply"`
		Reason string `json:"reason"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.Reply(req.GetLoggedInUser(r), id, b.Reply, b.Reason)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Your reply was recorded")
}

// ---- minutes

func BuildMinutes(w http.ResponseWriter, r *http.Request) {
	var b usecase.MinutesIn
	if !body(w, r, &b) {
		return
	}
	res, err := usecase.BuildMinutes(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	if b.Preview {
		ok(w, res, res.Message)
		return
	}
	created(w, res, res.Message)
}

func ListMinutes(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListMinutes(req.GetLoggedInUser(r), r.URL.Query().Get("search"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Minutes retrieved")
}

func GetMinute(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetMinute(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Minutes retrieved")
}

func reasonBody(w http.ResponseWriter, r *http.Request) (uint, string, bool) {
	id, good := idParam(w, r)
	var b struct {
		Reason string `json:"reason"`
		Note   string `json:"note"`
	}
	if !good || !body(w, r, &b) {
		return 0, "", false
	}
	if b.Reason == "" {
		b.Reason = b.Note
	}
	return id, b.Reason, true
}

func WithdrawMinute(w http.ResponseWriter, r *http.Request) {
	id, reason, good := reasonBody(w, r)
	if !good {
		return
	}
	if err := usecase.WithdrawMinute(req.GetLoggedInUser(r), id, reason); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Minutes withdrawn (they stay in the record)")
}

// ---- actions

func ListActions(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := usecase.ListActions(req.GetLoggedInUser(r), usecase.ActionFilter{Status: q.Get("status"), OwnerID: qint(r, "owner_id"),
		MeetingID: qint(r, "meeting_id"), Overdue: q.Get("overdue") == "1", NoOwner: q.Get("no_owner") == "1"})
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Actions retrieved")
}

func MyActions(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MyActions(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Your actions")
}

func AddAction(w http.ResponseWriter, r *http.Request) {
	var b usecase.ActionIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.AddAction(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Action created and the owner was told")
}

func MarkDone(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Note string `json:"note"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkDone(req.GetLoggedInUser(r), id, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Marked as done")
}

func Reassign(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		OwnerID uint   `json:"owner_id"`
		Due     string `json:"due"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.Reassign(req.GetLoggedInUser(r), id, b.OwnerID, b.Due)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Action updated")
}

func WithdrawAction(w http.ResponseWriter, r *http.Request) {
	id, reason, good := reasonBody(w, r)
	if !good {
		return
	}
	if err := usecase.WithdrawAction(req.GetLoggedInUser(r), id, reason); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Action withdrawn (it stays in the record)")
}

// ---- documents

func Templates(w http.ResponseWriter, r *http.Request) {
	ok(w, usecase.Templates(), "Templates retrieved")
}

func ListDocuments(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListDocuments(req.GetLoggedInUser(r), r.URL.Query().Get("status"), r.URL.Query().Get("kind"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Documents retrieved")
}

func GetDocument(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetDocument(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Document retrieved")
}

func DraftDocument(w http.ResponseWriter, r *http.Request) {
	var b usecase.DocIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.DraftDocument(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Draft saved")
}

func UpdateDocument(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b usecase.DocIn
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.UpdateDocument(req.GetLoggedInUser(r), id, b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Draft updated")
}

func SubmitDocument(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, msg, err := usecase.SubmitDocument(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, msg)
}

// ApproveDocument and ReturnDocument are retired (2026-10-14): letters are sent directly by the Secretary. The
// routes stay only so an old app gets a plain answer instead of a missing page.
func ApproveDocument(w http.ResponseWriter, r *http.Request) {
	req.SendSuccessResponse(w, false, nil, usecase.ErrNoApproval, http.StatusGone)
}

func ReturnDocument(w http.ResponseWriter, r *http.Request) {
	req.SendSuccessResponse(w, false, nil, usecase.ErrNoApproval, http.StatusGone)
}

func WithdrawDocument(w http.ResponseWriter, r *http.Request) {
	id, reason, good := reasonBody(w, r)
	if !good {
		return
	}
	if err := usecase.WithdrawDocument(req.GetLoggedInUser(r), id, reason); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Withdrawn (it stays in the record)")
}

// ---- notices

func SendNotice(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Title    string `json:"title"`
		Body     string `json:"body"`
		Audience string `json:"audience"`
	}
	if !body(w, r, &b) {
		return
	}
	v, msg, err := usecase.SendNotice(req.GetLoggedInUser(r), b.Title, b.Body, b.Audience)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, msg)
}

func ListNotices(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListNotices(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Notices retrieved")
}

func NoticeReaders(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.NoticeReaders(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Readers retrieved")
}

func RemindUnread(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	n, err := usecase.RemindUnread(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, map[string]int{"reminded": n}, "Reminded "+strconv.Itoa(n)+" people who had not read it")
}

func MyNotices(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MyNotices(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Your notices")
}

// ---- "Letters for me": open to every signed-in person; only what was addressed to the caller is ever returned.

func notFoundLetter(w http.ResponseWriter) {
	req.SendSuccessResponse(w, false, nil, usecase.NotFoundLetter, http.StatusNotFound)
}

func MyLetters(w http.ResponseWriter, r *http.Request) {
	me := req.GetLoggedInUser(r)
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	unreadOnly := r.URL.Query().Get("unread") == "1" || r.URL.Query().Get("unread") == "true"
	items, total, err := usecase.MyLetters(me, unreadOnly, page, limit)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, map[string]interface{}{"items": items, "total": total, "unread": usecase.UnreadLetters(me.ID)}, "Letters for you")
}

func GetMyLetter(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetMyLetter(req.GetLoggedInUser(r), id)
	if err != nil {
		notFoundLetter(w)
		return
	}
	ok(w, v, "Letter")
}

func MarkLetterRead(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	if err := usecase.MarkLetterRead(req.GetLoggedInUser(r), id); err != nil {
		notFoundLetter(w)
		return
	}
	ok(w, nil, "Marked as read")
}

func AudiencePreview(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Audience string `json:"audience"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.AudiencePreview(req.GetLoggedInUser(r), b.Audience)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Who it reaches")
}

func MarkNoticeRead(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	if err := usecase.MarkNoticeRead(req.GetLoggedInUser(r), id); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Marked as read")
}

// ---- register

func ListRegister(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := usecase.ListRegister(req.GetLoggedInUser(r), q.Get("direction"), q.Get("status"), q.Get("waiting") == "1", q.Get("search"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Register retrieved")
}

func LogIncoming(w http.ResponseWriter, r *http.Request) {
	var b usecase.RegisterIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.LogIncoming(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Entered as "+v.RefCode)
}

func UpdateRegister(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Status     string `json:"status"`
		WithUserID uint   `json:"with_user_id"`
		ReplyDue   string `json:"reply_due"`
		Notes      string `json:"notes"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.UpdateRegister(req.GetLoggedInUser(r), id, b.Status, b.WithUserID, b.ReplyDue, b.Notes)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Register updated")
}

func RemindWith(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	if err := usecase.RemindWith(req.GetLoggedInUser(r), id); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Reminder sent")
}

func WithdrawRegister(w http.ResponseWriter, r *http.Request) {
	id, reason, good := reasonBody(w, r)
	if !good {
		return
	}
	if err := usecase.WithdrawRegister(req.GetLoggedInUser(r), id, reason); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Withdrawn (it stays in the record)")
}

// ---- library, search, file, brief, people

func ListLibrary(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListLibrary(r.URL.Query().Get("search"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Library retrieved")
}

func GetLibrary(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetLibrary(id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Document retrieved")
}

func AddLibrary(w http.ResponseWriter, r *http.Request) {
	var b usecase.LibraryIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.AddLibrary(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Added to the library")
}

func ReviseLibrary(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b usecase.LibraryIn
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.ReviseLibrary(req.GetLoggedInUser(r), id, b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "New version saved (the old one stays in the history)")
}

func Search(w http.ResponseWriter, r *http.Request) {
	hits, msg := usecase.Search(req.GetLoggedInUser(r), r.URL.Query().Get("q"))
	ok(w, hits, msg)
}

func OperationFile(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.OperationFile(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Operation file built")
}

func Brief(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.MorningView(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Morning view")
}

func MySummary(w http.ResponseWriter, r *http.Request) {
	ok(w, usecase.Summary(req.GetLoggedInUser(r)), "Summary")
}

func People(w http.ResponseWriter, r *http.Request) {
	type p struct {
		ID   uint   `json:"id"`
		Name string `json:"name"`
		User string `json:"user_name"`
	}
	out := []p{}
	for _, x := range usecase.FindPeople(r.URL.Query().Get("q")) {
		out = append(out, p{x.ID, x.Name(), x.Username})
	}
	ok(w, out, "People")
}

// ---- intelligence: brief, last meeting, who is behind, chase replies

func MeetingBrief(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.MeetingBrief(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Meeting brief")
}

func LastMeeting(w http.ResponseWriter, r *http.Request) {
	ok(w, usecase.LastMeeting(req.GetLoggedInUser(r), r.URL.Query().Get("topic")), "Last meeting")
}

func WhoIsBehind(w http.ResponseWriter, r *http.Request) {
	people, noOwner, err := usecase.WhoIsBehind(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, map[string]interface{}{"people": people, "no_owner": noOwner}, "Who is behind")
}

func RemindPendingInvites(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	n, err := usecase.RemindPendingInvites(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, map[string]int{"reminded": n}, "Reminded "+strconv.Itoa(n)+" people who had not answered")
}

func RemindAllWaiting(w http.ResponseWriter, r *http.Request) {
	n, err := usecase.RemindAllWaiting(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, map[string]int{"reminded": n}, "Reminded "+strconv.Itoa(n)+" people about letters waiting")
}

// ---- priorities, patterns, approval brief, dependencies, matters

func Priorities(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Priorities(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "What matters most")
}

func Patterns(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Patterns(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Patterns")
}

func ApprovalBrief(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.ApprovalBrief(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Approval brief")
}

func SetDependency(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		BlockedByID uint `json:"blocked_by_id"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.SetDependency(req.GetLoggedInUser(r), id, b.BlockedByID)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Saved")
}

func ListMatters(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListMatters(req.GetLoggedInUser(r), r.URL.Query().Get("status"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Matters retrieved")
}

func CreateMatter(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Title       string `json:"title"`
		Keywords    string `json:"keywords"`
		OperationID uint   `json:"operation_id"`
	}
	if !body(w, r, &b) {
		return
	}
	v, msg, err := usecase.CreateMatter(req.GetLoggedInUser(r), b.Title, b.Keywords, b.OperationID)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, msg)
}

func GetMatter(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetMatter(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Matter retrieved")
}

func LinkToMatter(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Kind string `json:"kind"`
		ID   uint   `json:"id"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	if err := usecase.LinkRecord(req.GetLoggedInUser(r), id, b.Kind, b.ID); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Linked")
}

func CloseMatter(w http.ResponseWriter, r *http.Request) {
	id, note, good := reasonBody(w, r)
	if !good {
		return
	}
	if err := usecase.CloseMatter(req.GetLoggedInUser(r), id, note); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Matter closed (it stays in the record)")
}

// ---- attendance: users, operations, roll calls

func ListUsers(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	v, total, err := usecase.ListUsers(req.GetLoggedInUser(r), r.URL.Query().Get("search"), limit)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, map[string]interface{}{"people": v, "total": total}, "Users retrieved")
}

func AttendanceOf(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.AttendanceOf(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Attendance retrieved")
}

func OperationsAttendance(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.AllOperationsAttendance(req.GetLoggedInUser(r), r.URL.Query().Get("scope"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Operations retrieved")
}

func OperationAttendance(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.OperationAttendance(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Operation attendance")
}

func ListRollCalls(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := usecase.ListRollCalls(req.GetLoggedInUser(r), q.Get("kind"), qint(r, "operation_id"), q.Get("status"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Roll calls retrieved")
}

func StartRollCall(w http.ResponseWriter, r *http.Request) {
	var b usecase.RollIn
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.StartRollCall(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Roll call opened")
}

func GetRollCall(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.GetRollCall(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Roll call retrieved")
}

func MarkEntries(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		UserIDs []uint `json:"user_ids"`
		Status  string `json:"status"`
		Note    string `json:"note"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkEntries(req.GetLoggedInUser(r), id, b.UserIDs, b.Status, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Saved")
}

func MarkGuest(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Name   string `json:"name"`
		Status string `json:"status"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkGuest(req.GetLoggedInUser(r), id, b.Name, b.Status)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Saved")
}

func MarkAll(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		Status       string `json:"status"`
		OnlyUnmarked bool   `json:"only_unmarked"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkAll(req.GetLoggedInUser(r), id, b.Status, b.OnlyUnmarked)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Saved")
}

func RemoveEntry(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	var b struct {
		EntryID uint   `json:"entry_id"`
		UserID  uint   `json:"user_id"`
		Reason  string `json:"reason"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	var v usecase.RollCallView
	var err error
	if b.EntryID == 0 && b.UserID != 0 {
		v, err = usecase.RemovePerson(req.GetLoggedInUser(r), id, b.UserID, b.Reason)
	} else {
		v, err = usecase.RemoveEntry(req.GetLoggedInUser(r), id, b.EntryID, b.Reason)
	}
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Taken off the roll call (kept on record with the reason, not deleted)")
}

func CloseRollCall(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(w, r)
	if !good {
		return
	}
	v, err := usecase.CloseRollCall(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Roll call closed: anyone not marked was recorded as absent")
}

func ReopenRollCall(w http.ResponseWriter, r *http.Request) {
	id, reason, good := reasonBody(w, r)
	if !good {
		return
	}
	v, err := usecase.ReopenRollCall(req.GetLoggedInUser(r), id, reason)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Reopened (the reason is kept in the audit log)")
}

func Router(router *mux.Router) {
	g := router.PathPrefix("/api/v1/secretariat").Subrouter()
	g.Use(req.AuthMiddlewareSecretariat)
	g.HandleFunc("/brief", Brief).Methods("GET")
	g.HandleFunc("/people", People).Methods("GET")
	g.HandleFunc("/meetings", ListMeetings).Methods("GET")
	g.HandleFunc("/meetings", CreateMeeting).Methods("POST")
	g.HandleFunc("/meetings/check", CheckClash).Methods("POST")
	g.HandleFunc("/meetings/{id:[0-9]+}", EditMeeting).Methods("PATCH")
	g.HandleFunc("/meetings/{id:[0-9]+}/brief", MeetingBrief).Methods("GET")
	g.HandleFunc("/meetings/{id:[0-9]+}/remind-pending", RemindPendingInvites).Methods("POST")
	g.HandleFunc("/actions/behind", WhoIsBehind).Methods("GET")
	g.HandleFunc("/actions/{id:[0-9]+}/depends", SetDependency).Methods("POST")
	g.HandleFunc("/people/all", ListUsers).Methods("GET")
	g.HandleFunc("/people/{id:[0-9]+}/attendance", AttendanceOf).Methods("GET")
	g.HandleFunc("/attendance/operations", OperationsAttendance).Methods("GET")
	g.HandleFunc("/operations", OperationChoices).Methods("GET") // the light list for the pickers
	g.HandleFunc("/attendance/operations/{id:[0-9]+}", OperationAttendance).Methods("GET")
	g.HandleFunc("/roll-calls", ListRollCalls).Methods("GET")
	g.HandleFunc("/roll-calls", StartRollCall).Methods("POST")
	g.HandleFunc("/roll-calls/{id:[0-9]+}", GetRollCall).Methods("GET")
	g.HandleFunc("/roll-calls/{id:[0-9]+}/mark", MarkEntries).Methods("POST")
	g.HandleFunc("/roll-calls/{id:[0-9]+}/mark-guest", MarkGuest).Methods("POST")
	g.HandleFunc("/roll-calls/{id:[0-9]+}/mark-all", MarkAll).Methods("POST")
	g.HandleFunc("/roll-calls/{id:[0-9]+}/remove", RemoveEntry).Methods("POST")
	g.HandleFunc("/roll-calls/{id:[0-9]+}/close", CloseRollCall).Methods("POST")
	g.HandleFunc("/roll-calls/{id:[0-9]+}/reopen", ReopenRollCall).Methods("POST")
	g.HandleFunc("/priorities", Priorities).Methods("GET")
	g.HandleFunc("/patterns", Patterns).Methods("GET")
	g.HandleFunc("/documents/{id:[0-9]+}/brief", ApprovalBrief).Methods("GET")
	g.HandleFunc("/matters", ListMatters).Methods("GET")
	g.HandleFunc("/matters", CreateMatter).Methods("POST")
	g.HandleFunc("/matters/{id:[0-9]+}", GetMatter).Methods("GET")
	g.HandleFunc("/matters/{id:[0-9]+}/link", LinkToMatter).Methods("POST")
	g.HandleFunc("/matters/{id:[0-9]+}/close", CloseMatter).Methods("POST")
	g.HandleFunc("/register/remind-waiting", RemindAllWaiting).Methods("POST")
	g.HandleFunc("/meetings/{id:[0-9]+}/held", MarkHeld).Methods("POST")
	g.HandleFunc("/meetings/{id:[0-9]+}/cancel", CancelMeeting).Methods("POST")
	g.HandleFunc("/minutes", BuildMinutes).Methods("POST")
	g.HandleFunc("/minutes/{id:[0-9]+}/withdraw", WithdrawMinute).Methods("POST")
	g.HandleFunc("/actions", ListActions).Methods("GET")
	g.HandleFunc("/actions", AddAction).Methods("POST")
	g.HandleFunc("/actions/{id:[0-9]+}/reassign", Reassign).Methods("POST")
	g.HandleFunc("/actions/{id:[0-9]+}/withdraw", WithdrawAction).Methods("POST")
	g.HandleFunc("/templates", Templates).Methods("GET")
	g.HandleFunc("/documents", ListDocuments).Methods("GET")
	g.HandleFunc("/documents", DraftDocument).Methods("POST")
	g.HandleFunc("/documents/{id:[0-9]+}", GetDocument).Methods("GET")
	g.HandleFunc("/documents/{id:[0-9]+}", UpdateDocument).Methods("PATCH")
	g.HandleFunc("/documents/{id:[0-9]+}/submit", SubmitDocument).Methods("POST")
	g.HandleFunc("/documents/{id:[0-9]+}/approve", ApproveDocument).Methods("POST")
	g.HandleFunc("/documents/{id:[0-9]+}/return", ReturnDocument).Methods("POST")
	g.HandleFunc("/documents/{id:[0-9]+}/withdraw", WithdrawDocument).Methods("POST")
	g.HandleFunc("/audience/preview", AudiencePreview).Methods("POST")
	g.HandleFunc("/notices", SendNotice).Methods("POST")
	g.HandleFunc("/notices", ListNotices).Methods("GET")
	g.HandleFunc("/notices/{id:[0-9]+}/readers", NoticeReaders).Methods("GET")
	g.HandleFunc("/notices/{id:[0-9]+}/remind", RemindUnread).Methods("POST")
	g.HandleFunc("/register", ListRegister).Methods("GET")
	g.HandleFunc("/register", LogIncoming).Methods("POST")
	g.HandleFunc("/register/{id:[0-9]+}", GetRegisterEntry).Methods("GET")
	g.HandleFunc("/register/{id:[0-9]+}", UpdateRegister).Methods("PATCH")
	g.HandleFunc("/register/{id:[0-9]+}/remind", RemindWith).Methods("POST")
	g.HandleFunc("/register/{id:[0-9]+}/photo", SetRegisterPhoto).Methods("POST")
	g.HandleFunc("/register/{id:[0-9]+}/withdraw", WithdrawRegister).Methods("POST")
	g.HandleFunc("/library", AddLibrary).Methods("POST")
	g.HandleFunc("/library/{id:[0-9]+}/revise", ReviseLibrary).Methods("POST")
	g.HandleFunc("/operation-file/{id:[0-9]+}", OperationFile).Methods("GET")

	open := router.PathPrefix("/api/v1/secretariat").Subrouter()
	open.Use(req.AuthMiddleware)
	open.HandleFunc("/my/summary", MySummary).Methods("GET")
	open.HandleFunc("/my/actions", MyActions).Methods("GET")
	open.HandleFunc("/my/invitations", MyInvitations).Methods("GET")
	open.HandleFunc("/my/notices", MyNotices).Methods("GET")
	open.HandleFunc("/my/letters", MyLetters).Methods("GET")
	open.HandleFunc("/my/letters/{id:[0-9]+}", GetMyLetter).Methods("GET")
	open.HandleFunc("/my/letters/{id:[0-9]+}/read", MarkLetterRead).Methods("POST")
	open.HandleFunc("/actions/{id:[0-9]+}/done", MarkDone).Methods("POST")
	open.HandleFunc("/meetings/{id:[0-9]+}", GetMeeting).Methods("GET")
	open.HandleFunc("/meetings/{id:[0-9]+}/reply", Reply).Methods("POST")
	open.HandleFunc("/notices/{id:[0-9]+}/read", MarkNoticeRead).Methods("POST")
	open.HandleFunc("/minutes", ListMinutes).Methods("GET")
	open.HandleFunc("/minutes/{id:[0-9]+}", GetMinute).Methods("GET")
	open.HandleFunc("/library", ListLibrary).Methods("GET")
	open.HandleFunc("/library/{id:[0-9]+}", GetLibrary).Methods("GET")
	open.HandleFunc("/search", Search).Methods("GET")
	open.HandleFunc("/last-meeting", LastMeeting).Methods("GET")
}
