package usecase

// Phrase-routing rules for changing a planned meeting: move / reschedule / postpone it, rename it, change its time,
// day, place or agenda, add a person, take a person off. This file's name sorts BEFORE routing_admin.go, so these
// rules win for sentences that are really about a meeting. Each rule is narrow: the sentence must name a meeting, and
// sentences about notices, letters, actions, minutes, attendance or roll calls keep going where they went before.

const meetEditVeto = `\b(notice|circular|letters?|memo|remind|reminder|minutes|actions?|tasks?|roll call|attendance|apolog\w*|brief)\b`

func init() {
	addPhraseRules(
		rule(`\b(reschedule|postpone|put off|delay|push back|push forward|bring forward)\b.*\bmeetings?\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\bmeetings?\b.*\b(reschedule|postpone)\b`, "sec2-edit-meeting").veto(meetEditVeto+`|\b(has|have|is|was|been)\b`),
		rule(`\bmove\b (the |a |our |this |that |next |tomorrows? |todays? |fridays? |mondays? |monday |tuesday |wednesday |thursday |friday |saturday |sunday |leaders |planning |team |weekly |monthly |[a-z]+ )*meetings?\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\bchange\b.*\b(time|day|date|venue|place|location|title|name|agenda|hour)\b.*\bof\b.*\bmeetings?\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\bchange\b (the |a |our |this |that |[a-z]+ )*meetings? (time|day|date|venue|place|location|title|name|agenda|hour)\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\b(change|edit|update|alter|amend|modify)\b (the |a |our |this |that |next |tomorrows? |leaders |planning |weekly |monthly |team )*meetings?\b`, "sec2-edit-meeting").veto(meetEditVeto+`|\bmeetings? (with|about|for)\b`),
		rule(`\b(rename|retitle)\b.*\bmeetings?\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\b(change|update|edit|set|new)\b.*\b(agenda)\b.*\bmeetings?\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\b(add|invite|include|put)\b.*\b(to|into|on|in)\b (the |a |that |this |our |next |tomorrows? |[a-z]+ )*meetings?\b`, "sec2-edit-meeting").
			veto(meetEditVeto+`|\b(plan|schedule|arrange|organi[sz]e|set up|new)\b (a|an|another) meeting`),
		rule(`\b(remove|take|drop|uninvite|delete|cut)\b.*\b(from|off|out of)\b (the |a |that |this |our |next |tomorrows? |[a-z]+ )*meetings?\b`, "sec2-edit-meeting").veto(meetEditVeto),
		rule(`\b(uninvite|disinvite)\b`, "sec2-edit-meeting").veto(meetEditVeto),
	)
}
