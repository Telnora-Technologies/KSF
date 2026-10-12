package usecase

// The reasons behind the summaries, for "Why?". Written in plain words, from the rules the server really
// applies (so they cannot drift from what happens). A task without an entry here still gets the general reasons.

import (
	"fmt"
	"strings"

	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"gorm.io/gorm"
)

func init() {
	for id, fn := range map[string]func(db *gorm.DB, f fields) []string{
		"sec-plan-meeting": func(db *gorm.DB, f fields) []string {
			out := []string{"I check every invited person against running operations and other meetings, so nobody is double-booked."}
			ids, guests := secSplitPeople(f["people"])
			if cl, err := secUsecase.PreviewClash(f["date"]+" "+f["time"], 60, ids); err == nil {
				if len(cl.Clashes) == 0 {
					out = append(out, "Nobody invited has anything at that time.")
				}
				for _, c := range cl.Clashes {
					out = append(out, fmt.Sprintf("%s %s.", c.Person, c.Why))
				}
				if cl.Suggestion != "" {
					out = append(out, "I suggest "+cl.Suggestion+" because nobody invited has anything then (working hours, the next 14 days).")
				}
			}
			if len(guests) > 0 {
				out = append(out, "“"+strings.Join(guests, ", ")+"” has no account, so no notice can reach them: tell them yourself.")
			}
			return append(out, "Everyone with an account gets a notice and a reminder an hour before.")
		},
		"sec-minutes": func(db *gorm.DB, f fields) []string {
			return []string{"The lines become numbered minutes, the decisions are filed, and each action is given to its owner with a date.",
				"Names are matched to real accounts; one that matches nobody becomes a guest or an action with no owner (I warn you).",
				"Owners are told straight away, and the Admin is told if an action goes more than two days late."}
		},
		"sec-add-action": func(db *gorm.DB, f fields) []string {
			return []string{"The person is nudged the day before and on the day it is due, and chased every day once it is late.",
				"After two days late the Admin is told. Nobody else is: the Secretary answers to the Admin."}
		},
		"sec-draft-letter": func(db *gorm.DB, f fields) []string {
			return []string{"The letter is filled from the records (operation, venue, dates, Gideon) so nothing is retyped wrongly.",
				"It is only a draft. A letter gets its number and goes out only when the Admin approves it."}
		},
		"sec-approve": func(db *gorm.DB, f fields) []string {
			return []string{"Only the Admin may approve a letter, because the Secretary answers to the Admin.",
				"Approving numbers and seals it, and enters it in the correspondence register. A circular is also sent to its people."}
		},
		"sec-send-notice": func(db *gorm.DB, f fields) []string {
			return []string{"Every person it is sent to is recorded, so you can later see who has not read it and remind only them."}
		},
		"inv-issue": func(db *gorm.DB, f fields) []string {
			out := []string{"I check the store first: you cannot give out more than is on the shelf.",
				"The person gets a notice and confirms with their fingerprint or PIN on their own phone, so there is proof they received it.",
				"You can undo it for 10 minutes. After that it is corrected with a stock-take, never erased."}
			if label := f["item"]; label != "" {
				out = append(out, fmt.Sprintf("Right now the store holds %d %s.", storeCount(db, label), label))
			}
			return out
		},
		"inv-decide": func(db *gorm.DB, f fields) []string {
			return []string{"Approving issues what is in the store to the operation at once; what is short is listed and the person who asked is told what is still to come."}
		},
		"create-operation": func(db *gorm.DB, f fields) []string {
			return []string{"An operation with a start time in the future is Scheduled and starts by itself, with a reminder an hour before.",
				"Check-in only opens once it has started, inside the venue circle if a venue pin is set."}
		},
		"add-roster": func(db *gorm.DB, f fields) []string {
			return []string{"Being on a running operation's roster is what gives a person their role and their team.",
				"People already on another team for the same operation are flagged, because one person has one team per operation."}
		},
		"assign-gideon": func(db *gorm.DB, f fields) []string {
			return []string{"A Gideon commands one running operation at a time, and the role ends with the operation.",
				"A Gideon is operation-only: they do not close incidents."}
		},
		"reset-password": func(db *gorm.DB, f fields) []string {
			return []string{"Only the Admin can reset a password. The temporary one is shown once, and the person must choose their own at the next sign-in."}
		},
		"send-broadcast": func(db *gorm.DB, f fields) []string {
			return []string{"A broadcast reaches the people you choose by notice and phone buzz, and cannot be unsent."}
		},
		"change-operation": func(db *gorm.DB, f fields) []string {
			return []string{"Ending, cancelling or archiving changes what people can do on that operation straight away.",
				"Archiving hides it and keeps every record; I never delete here."}
		},
	} {
		if fl := findFlow(id); fl != nil {
			fl.Explain = fn
		}
	}
}
