package usecase

import (
	"strings"

	guideModel "github.com/ksf-service/pkg/guide/model"
	guideUsecase "github.com/ksf-service/pkg/guide/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

// handOverToGuide answers a sentence the Assistant has no thing for by asking the KSF Guide (the
// how-to helper). It says what the Guide found, or, when nothing matches, saves the question so the
// Admin can see what people ask for, and says so. handled is false only when the text is empty.
func handOverToGuide(actor userModel.Users, text string) ([]string, bool) {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil, false
	}
	res, err := guideUsecase.Ask(actor, text)
	if err != nil {
		return nil, false
	}
	var msgs []string
	if res.Answer != "" {
		msgs = append(msgs, res.Answer)
	}
	if len(res.Topics) > 0 {
		titles := make([]string, 0, 3)
		for i, t := range res.Topics {
			if i >= 3 {
				break
			}
			titles = append(titles, "• "+t.Title)
		}
		msgs = append(msgs, "I cannot do that one myself, but the KSF Guide has steps for it. Open the Guide card and look for:")
		msgs = append(msgs, titles...)
	}
	if len(msgs) > 0 {
		return append(msgs, "Or tap one of these:"), true
	}
	// nothing matched anywhere: keep the question, so we learn what to teach next
	if len(strings.Fields(text)) >= 3 && !financeKeepsPrivate(actor, text) {
		_, _, _ = guideUsecase.SaveQuestion(actor, guideModel.AskRequest{Text: text})
	}
	if financeKeepsPrivate(actor, text) {
		return []string{"I do not know that one yet. I have not saved it anywhere, because Finance questions stay private. Try the Guide card, or say it another way.", "Or tap one of these:"}, true
	}
	return []string{"I do not know that one yet. I have saved your question so the Admin can see it. You can also ask your team lead or the Admin with the button below.", "Or tap one of these:"}, true
}
