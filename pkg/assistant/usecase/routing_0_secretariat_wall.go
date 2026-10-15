package usecase

// The Secretariat wall as phrase rules (see secretariat_wall.go). They sit with the other routing_0 rules, ahead of
// the office and admin rules, so a sentence such as "send a notice to everyone" from the Admin gets the refusal
// instead of being taken for something else.

import secUsecase "github.com/ksf-service/pkg/secretariat/usecase"

// myLettersAsk: "my letters", "any letter for me", "what letters did I get", "letters sent to me", "dem send me letter".
const myLettersAsk = `\b(my|new|unread) (letters?|memos?)\b|` +
	`\b(any|a|new|some) (letters?|memos?)\b.*\b(for|to|sent to|addressed to) (me|us)\b|` +
	`\b(letters?|memos?) (that |which )?(was |were |has been |have been )?(sent |addressed |written |given )?(to|for) me\b|` +
	`\b(what|which|show|list|see|read|check)\b.*\b(letters?|memos?)\b.*\b(for me|to me|did i|do i|have i|i got|i have|i received|i get|my)\b|` +
	`\b(do i have|have i|have i got|did i get)\b.*\b(letters?|memos?)\b|` +
	`\b(them|they|secretary) (send|sent|wrote|write)\b.*\b(me|my)\b.*\b(letters?|memos?)\b|\b(letters?|memos?) wey (them|they|secretary)\b|` +
	`\bdid i get (a |any |the )?(letters?|memos?)\b`

// myLettersNot: writing, registering, approving, replying to or sending letters is the Secretary's work, not a look-up.
const myLettersNot = `\b(we|i) (sent|send|wrote|write|registered|drafted)\b|\bapprovals?\b|\bwaiting\b|\bsent by\b|\b(draft|write|compose|prepare|register|log|enter|file|withdraw|approve|reply|replied|unanswered|waiting for|receipts?|remind|chase|who has|who have)\b|\bsend (a|an|the|them)\b|\bletter to (the|a|an)\b|\bletter to [a-z]+ (about|on)\b`

func init() {
	notSecretary := func(c *phraseCtx) bool { return !secUsecase.IsSecretary(c.actor) }
	addPhraseRules(
		// the letters sent to ME (before the refusal, which would take "letter to ..." for Secretariat work)
		rule(myLettersAsk, "sec-my-letters").veto(myLettersNot),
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
