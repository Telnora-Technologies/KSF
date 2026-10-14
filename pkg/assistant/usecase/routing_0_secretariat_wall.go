package usecase

// The Secretariat wall as phrase rules (see secretariat_wall.go). They sit with the other routing_0 rules, ahead of
// the office and admin rules, so a sentence such as "send a notice to everyone" from the Admin gets the refusal
// instead of being taken for something else.

import secUsecase "github.com/ksf-service/pkg/secretariat/usecase"

func init() {
	notSecretary := func(c *phraseCtx) bool { return !secUsecase.IsSecretary(c.actor) }
	addPhraseRules(
		// the refusal (before anything else in the office or admin rules can take the sentence)
		rule(`.`, "sec-refused").needs(func(c *phraseCtx) bool {
			// The Admin is the one who used to do this work; other roles keep the answers they always had.
			if !notSecretary(c) || !isAdmin(c.actor) {
				return false
			}
			return secretariatWork(c.norm) || secretariatBrowse(c.norm)
		}),
		// what was sent to ME, for everyone (the Admin included)
		rule(`\b(what|which|any|show|list|see|read|check)\b.*\b(notices?|circulars?|announcements?)\b.*\b(i|me|my|mine)\b|\b(my|new|unread) (notices?|circulars?)\b|\b(notices?|circulars?|announcements?) (sent |addressed |given )?(to|for) me\b`, "sec-my-notices").
			veto(`\b(who|read by|not read|havent read|unread by|remind|send|post|issue|write|draft)\b`),
		// the Secretary's two ways to speak to everyone
		rule(`\b(broadcast|broadcasts)\b.*\b(everyone|everybody|all|staff|people)\b|\bbroadcast hub\b|\bmessage (everyone|everybody|all)\b|\bsend (everyone|everybody) a message\b|\bsend (a )?broadcast\b`, "sec-broadcast-all").
			needs(func(c *phraseCtx) bool { return secUsecase.IsSecretary(c.actor) }).veto(`\b(recall|withdraw|unsend|read|seen|receipts?)\b`),
		rule(`\b(announce|announcement|announcements|anounce|annouce|accounce)\b|\bnotify (everyone|everybody|all)\b`, "sec-send-notice").
			needs(func(c *phraseCtx) bool { return secUsecase.IsSecretary(c.actor) }).veto(`\b(recall|withdraw|unsend|read|seen|receipts?|broadcast)\b`),
	)
}
