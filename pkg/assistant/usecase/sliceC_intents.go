package usecase

// Slice C sentence rules. They are put IN FRONT of the existing intent rules, because the older, broader rules and
// keywords ("minutes", "meeting", "attendance", "mark ... present") would otherwise take these sentences first.
// A rule only fires for a flow the person may use (see intentFirst), so a plain user is not affected.

import "regexp"

func init() {
	re := regexp.MustCompile
	mine := []intentRule{
		// ---- Secretariat
		{re: re(`\b(cancel|cancelled|call off|scrap)\b.*\bmeeting\b`), flows: []string{"sec2-cancel-meeting"}, not: re(`\b(operation|incident)\b`)},
		{re: re(`\bmark\b.*\bmeeting\b.*\bheld\b|\bmeeting\b.*\b(was held|has been held|took place)\b|\bmeeting took place\b`), flows: []string{"sec2-mark-held"}, not: re(`^(when|what|where|who|which|how)\b`)},
		{re: re(`\breassign\b|\b(move|transfer)\b.*\bactions?\b.*\bto\b|\bchange (the )?owner\b`), flows: []string{"sec2-reassign-action"}, not: re(`\b(shift|shifts|incident|incidents|roster|gideon|operation|vehicle|zone)\b`)},
		{re: re(`\b(withdraw|retract|void)\b.*\b(minutes?)\b|\b(cancel|scrap)\b.*\bminutes\b`), flows: []string{"sec2-withdraw-minute"}},
		{re: re(`\b(withdraw|retract|void|scrap|drop)\b.*\b(actions?)\b`), flows: []string{"sec2-withdraw-action"}, not: re(`\b(minutes?|letter|register|meeting)\b`)},
		{re: re(`\b(withdraw|retract|void|scrap)\b.*\b(register|logged|incoming|received|log)\b`), flows: []string{"sec2-withdraw-register"}},
		{re: re(`\b(withdraw|retract|void|scrap)\b.*\b(letters?|memos?|circulars?|drafts?|documents?)\b`), flows: []string{"sec2-withdraw-document"}},
		{re: re(`\b(update|change)\b.*\b(register|letter book|incoming letter|received letter)\b|\b(mark)\b.*\bletter\b.*\b(answered|closed|replied)\b|\bpass\b.*\b(incoming|received)\b.*\bletter\b`), flows: []string{"sec2-update-register"}},
		{re: re(`\b(link|attach)\b.*\b(matter|thread)\b`), flows: []string{"sec2-matter-link"}},
		{re: re(`\b(close|finish|end|resolve)\b.*\b(matter|thread)\b`), flows: []string{"sec2-matter-close"}},
		{re: re(`\b(revise|update|edit|change)\b.*\b(library|standing document)\b`), flows: []string{"sec2-library-revise"}},
		{re: re(`\b(add|put|save|upload)\b.*\b(library|standing document)\b`), flows: []string{"sec2-library-add"}},
		{re: re(`\bsubmit\b.*\b(draft|letter|memo|circular|document)\b|\bsend\b.*\b(draft|letter|memo|circular)\b.*\bfor approval\b`), flows: []string{"sec2-submit-document"}},
		{re: re(`\b(reopen|re open)\b.*\b(roll call|attendance)\b|\bopen\b.*\b(roll call|attendance)\b.*\bagain\b`), flows: []string{"sec2-roll-reopen"}},
		{re: re(`\b(remove|take off|drop)\b.*\b(roll call|attendance)\b`), flows: []string{"sec2-roll-remove"}},
		{re: re(`\bmark (everyone|everybody|all)\b`), flows: []string{"sec2-roll-mark-all"}},
		{re: re(`\bsecretariat (desk|status|overview|summary|at a glance)\b|\bhow is the secretariat\b|\bsecretariat\b.*\bat a glance\b`), flows: []string{"sec2-admin-desk"}},

		// ---- Inventory
		{re: re(`\bundo\b.*\b(anyone|someone|somebody|else|another|other|guardian)\b|\bundo (a|any|the) (move|issue)\b`), flows: []string{"inv2-undo-any"}},
		{re: re(`\b(what|which|show|list|who)\b.*\b(equipment )?requests?\b`), flows: []string{"inv2-requests"}, not: re(`\b(approve|refuse|decide|reject|deny|ask for|asking|i need)\b`)},
		{re: re(`\b(what|which|show|list)\b.*\bkits?\b`), flows: []string{"inv2-kits"}, not: re(`\b(issue|give|create|make|save|new|change)\b`)},
		{re: re(`\bi (have )?counted\b|\bcorrect(ed)? the count\b|\badjust the (count|stock)\b|\brecount\b|\bthe count is wrong\b`), flows: []string{"inv2-count-item"}, not: re(`\bstock take\b|\bstocktake\b`)},
		{re: re(`\b(change|set|update|edit|raise|lower)\b.*\b(minimum|min level|reorder level|shelf|storage place|serial number)\b|\b(edit|update|change|amend)\b.*\b(an item|the item|item details|store item)\b|\bitem\b.*\bserviced\b`), flows: []string{"inv2-edit-item"}, not: re(`\b(operation|zone|venue|user|gideon)\b`)},
	}
	intentList = append(mine, intentList...)
}
