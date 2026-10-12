package usecase

// A team lead or a Gideon sending a message to their own people. The people are worked out here from
// the roster (the Gideon's whole operation, or the teams the person leads, never themselves), and the
// app's own broadcast rules check again who this person may reach before anything is sent.

import (
	"errors"
	"fmt"
	"strings"

	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, messageMyPeopleFlow())
}

// myPeopleIDs are the people a team lead or Gideon may message on one operation.
func myPeopleIDs(db *gorm.DB, actor userModel.Users, opID uint) []uint {
	roles := map[string]bool{}
	gideon := false
	for _, p := range myPlaces(db, actor) {
		if p.OperationID != opID {
			continue
		}
		if p.Gideon {
			gideon = true
		}
		if p.IsLead {
			roles[p.Role] = true
		}
	}
	q := db.Table("special_role_assignments").Where("operation_id = ? AND user_id <> ?", opID, actor.ID)
	if !gideon {
		if len(roles) == 0 {
			return nil
		}
		rs := make([]string, 0, len(roles))
		for r := range roles {
			rs = append(rs, r)
		}
		q = q.Where("role IN ?", rs)
	}
	var ids []uint
	q.Distinct().Pluck("user_id", &ids)
	return ids
}

func messageMyPeopleFlow() flowDef {
	askerPlace := func(p myPlace) bool { return p.IsLead || p.Gideon }
	return flowDef{
		ID: "message-my-people", Title: "Send a message to my team", Who: canAskTeam,
		Keywords: []string{"message my team", "send a message to my team", "tell my team", "broadcast to my team", "announce to my team", "message everyone on my operation", "send a broadcast", "broadcast", "announce", "tell everyone"},
		Fields: []fieldDef{
			{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: placeOptions(askerPlace)},
			{Key: "message", Kind: model.KindText, Prompt: "What should the message say?", Check: checkName(500, "message")},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			oid, _ := num(f["operation"])
			who := "your team"
			if isGideonOf(db, f) {
				who = "everyone on the operation"
			}
			return []string{
				"Send a message to " + who + " on " + opName(db, f["operation"]) + ".",
				"Message: " + f["message"],
				fmt.Sprintf("About %s will be notified.", peopleCount(len(myPeopleIDs(db, actorOf(f), oid)))),
			}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			oid, _ := num(f["operation"])
			ids := myPeopleIDs(db, actor, oid)
			if len(ids) == 0 {
				return result{}, errors.New("there is nobody on your team to send it to")
			}
			item := broadcastModel.Broadcast{Title: "Message from " + strings.TrimSpace(actor.Firstname+" "+actor.Lastname), Type: "text", Message: f["message"]}
			for _, id := range ids {
				uid := id
				item.Targets = append(item.Targets, broadcastModel.BroadcastTarget{UserId: &uid})
			}
			item = broadcastUsecase.NewBroadcastFromRequest(item)
			if err := item.Validate(); err != nil {
				return result{}, err
			}
			if _, err := broadcastUsecase.BroadCastMessage(item, actor); err != nil {
				return result{}, err
			}
			return result{Messages: []string{fmt.Sprintf("Done. Your message was sent to %s.", peopleCount(len(ids)))}}, nil
		},
	}
}
