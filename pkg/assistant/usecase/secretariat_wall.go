package usecase

// The Secretariat is the Secretary's work (owner decision, 2026-10-14). The Admin is not a Secretariat user: the Admin
// only RECEIVES notices, invitations, reminders and letters, like everyone else. So the Admin (or anybody but the Secretary) who asks
// the Assistant to do Secretariat work (plan a meeting, approve or send a letter, send a notice, take attendance, log a
// letter, write minutes) gets ONE plain refusal and nothing else. The Admin is the one who used to do this work, so the
// phrase rule below applies to the Admin; every other role never had these flows and keeps the answer it always had.
// What is addressed to the person (their notices, meetings, actions) is still answered for everyone.
//
// Also here: the Secretary's two ways to speak to everyone.
//   - "announce to everyone ..." sends a NOTICE (sec-send-notice, with read tracking), and
//   - "broadcast to everyone ..." sends an ordinary message from the Broadcast Hub (sec-broadcast-all), never an
//     emergency alert.

import (
	"fmt"
	"regexp"
	"strings"

	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// secretariatRefusal is the one sentence given to the Admin (or anybody but the Secretary) who asks for Secretariat work.
const secretariatRefusal = "The Secretariat is the Secretary's work. I can show you what was sent to you."

func init() {
	flows = append(flows, secretariatWallFlows()...)
}

func secretariatWallFlows() []flowDef {
	return []flowDef{
		{
			ID: "sec-refused", Title: "The Secretariat's work", Who: notSecretaryWho,
			Lookup: func(db *gorm.DB, a userModel.Users, f fields) (result, error) {
				return result{Messages: []string{secretariatRefusal}}, nil
			},
		},
		{
			ID: "sec-broadcast-all", Title: "Send an ordinary message to everyone (Broadcast Hub)", Who: secretaryWho,
			Keywords: []string{"broadcast to everyone", "broadcast to all", "send a broadcast to everyone", "message everyone", "send everyone a message", "broadcast hub"},
			Fields: []fieldDef{
				{Key: "title", Kind: model.KindText, Prompt: "A short title? (optional)", Optional: true, SkipLabel: "Use a standard title", Check: checkName(80, "title")},
				{Key: "message", Kind: model.KindText, Prompt: "What should the message say?", Check: checkName(500, "message")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				var n int64
				db.Table("users").Where("deleted_at IS NULL AND status = ?", userModel.USER_STATUS_ACTIVE).Count(&n)
				return []string{
					"Send an ordinary message to everyone from the Broadcast Hub.",
					"Title: " + secBroadcastTitle(f),
					"Message: " + f["message"],
					fmt.Sprintf("About %s will be notified. It is not an emergency alert.", peopleCount(int(n))),
					"You can see who has read it, and take it back while nobody has.",
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				item := broadcastModel.Broadcast{Title: secBroadcastTitle(f), Type: "text", Message: f["message"]}
				item = broadcastUsecase.NewBroadcastFromRequest(item)
				if err := item.Validate(); err != nil {
					return result{}, err
				}
				if err := broadcastUsecase.ValidateSecretaryBroadcast(item); err != nil {
					return result{}, err
				}
				if _, err := broadcastUsecase.BroadCastMessage(item, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The message was sent to everyone."}}, nil
			},
		},
	}
}

func secBroadcastTitle(f fields) string {
	t := strings.TrimSpace(f["title"])
	if t == "" || t == model.Skip {
		return "Message from the Secretary"
	}
	return t
}

// ---------------------------------------------------------------- the refusal as a phrase rule

var (
	// Secretariat WORK, said by anybody who is not the Secretary.
	secWallWork = []*regexp.Regexp{
		regexp.MustCompile(`\b(plan|schedule|arrange|organi[sz]e|book|call|fix)\b.*\bmeetings?\b|\bset up (a|an|the) (new )?meeting\b|\bnew meeting\b`),
		regexp.MustCompile(`^(a |the |our |new |another )?meetings? (with|for|about)\b|\b(want|need|like|have|got) to (have |hold |set up |arrange )?(a |an |the )?meetings? (with|for|about)\b`),
		regexp.MustCompile(`\bap+rov\w*\b.*\b(letters?|memos?|circulars?)\b|\bsign off\b.*\b(letters?|memos?)\b|\bletters? (waiting|for approval)\b|\b(letters?|memos?|circulars?)\b.*\b(for|awaiting) approval\b`),
		regexp.MustCompile(`\b(send|post|issue|put out|publish|write)\b (an? |the |a new |new )?(notices?|circulars?)\b|^notice (for|to)\b`),
		regexp.MustCompile(`\b(send|issue|post)\b (an? |the |a new |new )?(letters?|memos?)\b`),
		regexp.MustCompile(`\broll ?calls?\b|\btake attendance\b|\battendance (register|sheet)\b`),
		regexp.MustCompile(`\b(register|log|enter|file)\b (an? |the )?(incoming |received )?letters?\b|\bwe received a letter\b|\bincoming letters?\b`),
		regexp.MustCompile(`\b(draft|write|prepare|compose)\b.*\b(letters?|memos?)\b|\bletter to\b`),
		regexp.MustCompile(`\b(write|draft|file|take|prepare|build|type)\b.*\bminutes\b|\bminutes of\b`),
		regexp.MustCompile(`^how is (the )?(secretary|secretariat)\b|\bsecretariat (desk|status|overview|summary)\b|\bsecretariat\b.*\bat a glance\b`),
	}
	secWallMeetingEdit = regexp.MustCompile(`\b(change|move|postpone|reschedule|rename|edit|cancel|call off|add|remove|invite)\b.*\bmeetings?\b`)
	secWallNot         = regexp.MustCompile(`\d+ minutes?|minutes ago|few minutes|some minutes|^(when|where|what time|do i|am i)\b`)

	// Look-ups that browse the Secretary's own records: refused for the Admin too (the Admin sees only what is addressed to them).
	secWallBrowse = []*regexp.Regexp{
		regexp.MustCompile(`\bletters?\b.*\b(repl(y|ied)|unanswered|waiting for)\b`),
		regexp.MustCompile(`\bwho\b.*\b(behind|lagging|dragging|late)\b|\bwho\b.*\b(hasnt|has not|havent|have not|never)\b.*\b(finished|done)\b`),
		regexp.MustCompile(`\b(actions?|tasks?)\b.*\b(still open|overdue|outstanding)\b|\b(open|overdue|outstanding) (actions?|tasks?)\b`),
	}
	secWallBrowseNot = regexp.MustCompile(`\b(my|mine|i|me)\b|routine|incident|shift|checkin|check in`)
)

// secretariatWork says whether a (tidied) sentence asks for the Secretariat's work.
func secretariatWork(n string) bool {
	if n == "" || secWallNot.MatchString(n) {
		return false
	}
	for _, re := range secWallWork {
		if re.MatchString(n) {
			return true
		}
	}
	return secWallMeetingEdit.MatchString(n) && !regexp.MustCompile(`\b(my|our|mine)\b`).MatchString(n)
}

func secretariatBrowse(n string) bool {
	if n == "" || secWallBrowseNot.MatchString(n) {
		return false
	}
	for _, re := range secWallBrowse {
		if re.MatchString(n) {
			return true
		}
	}
	return false
}
