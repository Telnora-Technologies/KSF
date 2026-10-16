package usecase

// The Finance Assistant: "payee confirms by link". Finance holders only, like every other fin- flow.
//
//   fin-confirm-who   "did Musa confirm?"  Looks at the vouchers and advance slips for that name. Changes nothing.
//   fin-confirm-list  "which vouchers are not confirmed?"  Lists the ones nobody has confirmed. Changes nothing.
//   fin-confirm-make  "make a confirm link for PV-2026-0001"  The Assistant NEVER makes, shows or sends a link: the
//                     link is a private secret and chat answers are kept in the Assistant's history. It points to
//                     Finance > Documents > Get confirm link instead.

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func financeConfirmFlows() []flowDef {
	return []flowDef{confirmWhoLookup(), confirmListLookup(), confirmMakeLookup()}
}

const confirmWhere = "Open Finance > Documents, find the voucher or advance slip, and tap “Get confirm link”."

var (
	confirmWhoRe = regexp.MustCompile(`(?i)\b(?:did|has|have|had|does|do|is|was)\s+(.+?)\s+(?:yet\s+)?(?:confirm\w*|acknowledg\w*|respond\w*|repl(?:y|ied)|answer\w*|sign\w*|approv\w*)\b`)
	confirmWho2Re = regexp.MustCompile(`(?i)\bconfirmation\s+(?:from|of|by)\s+(.+?)\s*$`)
	confirmFiller = toSet("the", "a", "an", "my", "our", "we", "i", "they", "he", "she", "yet", "already", "voucher", "vouchers", "payment", "payments", "advance", "slip", "slips",
		"link", "links", "pls", "please", "money", "paid")
)

func confirmKindWord(kind string) string {
	if kind == "advance" {
		return "advance slip"
	}
	return "voucher"
}

// confirmDay writes the day an answer came, in Nigerian time.
func confirmDay(r finUsecase.ConfirmRow) string {
	if r.RespondedAt == nil {
		return ""
	}
	return prettyDay(r.RespondedAt.In(timeutil.WAT).Format("2006-01-02"))
}

func confirmLine(r finUsecase.ConfirmRow) string {
	what := fmt.Sprintf("%s %s to %s (%s)", confirmKindWord(r.Kind), r.Number, r.PartyName, r.Amount)
	switch r.Status {
	case "confirmed":
		by := r.TypedName
		if by == "" {
			by = r.PartyName
		}
		return fmt.Sprintf("Yes. %s confirmed the %s, %s.", by, what, confirmDay(r))
	case "disputed":
		return fmt.Sprintf("No. They said the %s is not right, %s. Look at it in Documents.", what, confirmDay(r))
	case "open":
		return fmt.Sprintf("Not yet. The link for the %s is still waiting for an answer.", what)
	case "expired":
		return fmt.Sprintf("Not yet. The link for the %s ran out with no answer. Make a new one in Documents.", what)
	}
	return fmt.Sprintf("No link has been made for the %s yet. %s", what, confirmWhere)
}

// ---------------------------------------------------------------- did somebody confirm

func confirmNameFrom(text string) string {
	var name string
	if m := confirmWhoRe.FindStringSubmatch(text); m != nil {
		name = m[1]
	} else if m := confirmWho2Re.FindStringSubmatch(text); m != nil {
		name = m[1]
	}
	w := strings.Fields(strings.Trim(name, ".,;:!?\"'"))
	for len(w) > 0 && confirmFiller[strings.ToLower(w[0])] {
		w = w[1:]
	}
	for len(w) > 0 && confirmFiller[strings.ToLower(w[len(w)-1])] {
		w = w[:len(w)-1]
	}
	return niceName(strings.Join(w, " "))
}

func confirmWhoLookup() flowDef {
	return flowDef{
		ID: "fin-confirm-who", Title: "Did the payee confirm?", Who: financeWho,
		Fields: []fieldDef{{Key: "payee", Kind: model.KindText, Prompt: "Who? Type the name of the person or shop that was paid.", Check: checkName(120, "name")}},
		Pre: func(db *gorm.DB, text string, f fields) []string {
			if n := confirmNameFrom(text); n != "" && len([]rune(n)) >= 2 {
				f["payee"] = n
			}
			return nil
		},
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			rows, err := finUsecase.ListConfirmations(actor, false, f["payee"], 5)
			if err != nil {
				return result{}, err
			}
			if len(rows) == 0 {
				return result{Messages: []string{"I find no payment voucher or advance slip that was issued to " + f["payee"] + "."}}, nil
			}
			var msgs []string
			for _, r := range rows {
				msgs = append(msgs, confirmLine(r))
			}
			return result{Messages: msgs}, nil
		},
	}
}

// ---------------------------------------------------------------- which are not confirmed

func confirmListLookup() flowDef {
	return flowDef{
		ID: "fin-confirm-list", Title: "Which vouchers are not confirmed?", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			rows, err := finUsecase.ListConfirmations(actor, true, "", 200)
			if err != nil {
				return result{}, err
			}
			if len(rows) == 0 {
				return result{Messages: []string{"Every voucher and advance slip you issued has been confirmed by the person paid."}}, nil
			}
			var lines []string
			for _, r := range rows {
				state := "no link made"
				switch r.Status {
				case "open":
					state = "waiting for an answer"
				case "expired":
					state = "link ran out"
				case "disputed":
					state = "said it is not right"
				case "withdrawn":
					state = "link taken back"
				}
				lines = append(lines, fmt.Sprintf("• %s %s to %s, %s: %s.", confirmKindWord(r.Kind), r.Number, r.PartyName, r.Amount, state))
			}
			head := fmt.Sprintf("%d not confirmed yet:", len(rows))
			return result{Messages: append([]string{head}, finBullets(lines, 12)...)}, nil
		},
	}
}

// ---------------------------------------------------------------- make a link: a pointer only

func confirmMakeLookup() flowDef {
	return flowDef{
		ID: "fin-confirm-make", Title: "Make a confirm link", Who: financeWho,
		Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			return result{Messages: []string{
				"I do not make or show confirm links in chat, because a link is a private secret and this chat is kept. " + confirmWhere,
				"The link works for 14 days. Send it to the person yourself, by WhatsApp, SMS or email.",
			}}, nil
		},
	}
}

func init() {
	for typo, word := range map[string]string{"confrim": "confirm", "comfirm": "confirm", "confim": "confirm", "confirmd": "confirmed", "confrimed": "confirmed", "comfirmed": "confirmed", "confirmaton": "confirmation"} {
		if _, exists := spokenWords[typo]; !exists {
			spokenWords[typo] = word
		}
	}
}
