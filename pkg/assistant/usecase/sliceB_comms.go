package usecase

// Slice B, communication: take back a message nobody has read, and see who has read a message.
// "Remove for everyone" and the emergency push are NOT here: they are buttons on the website and phone
// ("Emergency Push" page for the alert), where the extra care they need is built in.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type sbBroadcastRow struct {
	ID        uint
	Title     string
	Type      string
	CreatedAt time.Time
}

// sbMyBroadcasts lists the Admin's own recent broadcasts, newest first. With unreadOnly it lists only
// the ones nobody has read yet (the only ones that can be taken back). Emergency alerts are left out.
func sbMyBroadcasts(db *gorm.DB, adminID uint, unreadOnly bool, limit int) []sbBroadcastRow {
	q := db.Table("broadcasts").Select("id, title, type, created_at").
		Where("creator_id = ? AND type <> ?", adminID, "emergency")
	if unreadOnly {
		q = q.Where("NOT EXISTS (SELECT 1 FROM notifications n WHERE n.reference_type = ? AND n.reference_id = broadcasts.id AND n.is_read = ?)", "broadcast", true)
	}
	var rows []sbBroadcastRow
	q.Order("created_at DESC, id DESC").Limit(limit).Scan(&rows)
	return rows
}

func sbRecipientCount(db *gorm.DB, broadcastID uint) int64 {
	var n int64
	db.Table("notifications").Where("reference_type = ? AND reference_id = ?", "broadcast", broadcastID).Count(&n)
	return n
}

func sbBroadcastOptions(unreadOnly bool, emptyLabel string) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		rows := sbMyBroadcasts(db, actorOf(f).ID, unreadOnly, 15)
		out := make([]model.Option, 0, len(rows)+1)
		for _, r := range rows {
			out = append(out, model.Option{
				Value: idText(r.ID),
				Label: fmt.Sprintf("“%s”, %s, %d people", sbCut(r.Title, 40), sbAgo(r.CreatedAt), sbRecipientCount(db, r.ID)),
			})
		}
		if len(out) == 0 && emptyLabel != "" {
			out = append(out, model.Option{Value: "none", Label: emptyLabel})
		}
		return out
	}
}

func sbBroadcastError(err error) error {
	if err == nil {
		return nil
	}
	m := err.Error()
	switch {
	case strings.Contains(m, "already been read"):
		return errors.New("at least one person has already read this message, so it can no longer be taken back. Send a follow-up broadcast to correct it instead")
	case strings.Contains(m, "not found") || strings.Contains(m, "record not found"):
		return errors.New("I could not find that broadcast any more (it may already have been recalled)")
	}
	return err
}

func sbReadBroadcast(db *gorm.DB, id string) (sbBroadcastRow, bool) {
	n, ok := num(id)
	if !ok {
		return sbBroadcastRow{}, false
	}
	var rows []sbBroadcastRow
	db.Table("broadcasts").Select("id, title, type, created_at").Where("id = ?", n).Limit(1).Scan(&rows)
	if len(rows) == 0 {
		return sbBroadcastRow{}, false
	}
	return rows[0], true
}

func lookupSBReceipts(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	n, ok := num(f["broadcast"])
	if !ok {
		return result{Messages: []string{"You have not sent any broadcasts yet, so there is nothing to check."}}, nil
	}
	b, found := sbReadBroadcast(db, f["broadcast"])
	if !found {
		return result{}, errors.New("I could not find that broadcast")
	}
	list, err := broadcastUsecase.GetBroadcastReceipts(n, actor)
	if err != nil {
		return result{}, err
	}
	head := fmt.Sprintf("“%s”, sent %s.", sbCut(b.Title, 60), sbAgo(b.CreatedAt))
	if len(list) == 0 {
		return result{Messages: []string{head, "Nobody is recorded as having received it. It may be an older message from before read records were kept."}}, nil
	}
	read := 0
	var unread []string
	for _, r := range list {
		if r.IsRead {
			read++
		} else {
			unread = append(unread, r.Name)
		}
	}
	msgs := []string{head, fmt.Sprintf("%d received it: %d have read it, %d have not.", len(list), read, len(unread))}
	if len(unread) > 0 {
		shown := unread
		if len(shown) > 15 {
			shown = shown[:15]
		}
		msgs = append(msgs, "Not read yet: "+strings.Join(shown, ", ")+".")
		if len(unread) > 15 {
			msgs = append(msgs, fmt.Sprintf("…and %d more.", len(unread)-15))
		}
		if read == 0 {
			msgs = append(msgs, "Nobody has read it, so it can still be taken back if you need to.")
		}
	} else {
		msgs = append(msgs, "Everyone has read it.")
	}
	return result{Messages: msgs}, nil
}

func sbCommsFlows() []flowDef {
	return []flowDef{
		{
			ID: "adm-recall-broadcast", Title: "Take back a broadcast nobody has read",
			Keywords: []string{"recall the broadcast", "recall a broadcast", "recall broadcast", "recall the message", "recall a message", "delete the broadcast", "delete a broadcast", "delete broadcast", "delete the message i sent", "take back the broadcast", "take back a broadcast", "take back the message", "take back a message", "take back my message", "unsend the broadcast", "unsend the message", "unsend a message", "withdraw the broadcast", "withdraw the message", "retract the broadcast", "cancel the broadcast", "undo the broadcast", "remove the broadcast", "remove broadcast", "i sent the wrong message", "wrong broadcast"},
			Fields: []fieldDef{
				{Key: "broadcast", Kind: model.KindChoice, Prompt: "Which of your broadcasts should be taken back? Only ones nobody has read are listed.",
					Options: sbBroadcastOptions(true, "Nothing to take back: every broadcast of yours has been read, or you have sent none"),
					Why:     "Once even one person has read a message it cannot be taken back, because it would just seem to vanish for them without un-telling them anything."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				b, ok := sbReadBroadcast(db, f["broadcast"])
				if !ok {
					return []string{"There is nothing to take back: every broadcast of yours has been read, or you have sent none."}
				}
				return []string{
					fmt.Sprintf("Take back the broadcast “%s”, sent %s to %d people.", sbCut(b.Title, 60), sbAgo(b.CreatedAt), sbRecipientCount(db, b.ID)),
					"Nobody has read it yet. It will be deleted from everyone's list. This cannot be undone: the message is gone, not hidden.",
					"If somebody reads it before you tap Yes, the system will refuse and tell you.",
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				id, ok := num(f["broadcast"])
				if !ok {
					return result{}, errors.New("there is nothing to take back")
				}
				if err := broadcastUsecase.RecallBroadcast(id, actor); err != nil {
					return result{}, sbBroadcastError(err)
				}
				return result{Messages: []string{"Done. The broadcast was taken back before anyone read it."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				id, ok := num(f["broadcast"])
				if !ok {
					return nil
				}
				var left int64
				db.Model(&broadcastModel.Broadcast{}).Where("id = ?", id).Count(&left)
				people := sbRecipientCount(db, id)
				if left > 0 || people > 0 {
					return []string{"Problem: the broadcast is still there (" + fmt.Sprintf("%d record, %d people still have it", left, people) + ")."}
				}
				return []string{"the broadcast is gone and nobody has it any more."}
			},
		},
		{
			ID: "adm-broadcast-receipts", Title: "Who has read my broadcast?",
			Keywords: []string{"who read my broadcast", "who read the broadcast", "who read my message", "who read the message", "broadcast receipts", "who has seen my broadcast", "who saw my broadcast", "who opened my broadcast", "did everyone read my", "did everyone see my broadcast", "who still has not read my broadcast", "has anyone read my broadcast"},
			Fields: []fieldDef{
				{Key: "broadcast", Kind: model.KindChoice, Prompt: "Which of your broadcasts?",
					Options: sbBroadcastOptions(false, "You have not sent any broadcasts yet")},
			},
			Lookup: lookupSBReceipts,
		},
	}
}

func init() { sbAppend(sbCommsFlows()...) }
