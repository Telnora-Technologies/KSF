package usecase

// Guides for the Guardian (Inventory), for a Gideon or team lead asking for equipment, and for everyone who is
// issued equipment. Written in the real words of the real screens, and of the Assistant's sentences. There is no
// money anywhere in Inventory.

import "github.com/ksf-service/pkg/guide/model"

const catInventory = "Inventory"

var forInventory = []string{model.AudienceInventory, model.AudienceAdmin}

func init() {
	catalog = append(catalog, inventoryGuides...)
}

var inventoryGuides = []guideTopic{
	{Topic: model.Topic{
		ID: "inv-issue", Title: "How do I give equipment to someone?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"issue", "give out", "hand out", "equipment", "vests", "radios", "lend", "issue equipment", "give a radio"},
		Intro:    "The quickest way is to tell the Assistant in one sentence.",
		Steps: []string{
			"Open the Assistant (the “Open the Assistant” button on your home screen).",
			"Type, for example: “issue 10 vests to Mia Obi”, or “radio 14 to Mia Obi”.",
			"Answer the one question it may ask (when it should come back), then read the summary and tap Yes.",
			"Or open “Items & stock”, find the item and tap “Issue”, choose the person and tap “Issue it”.",
		},
		Tip:   "The person is asked to confirm in their own app with their fingerprint or PIN. You can undo any action for 10 minutes.",
		Route: "/(app)/inventoryItems", RouteLabel: "Open Items & stock",
	}},
	{Topic: model.Topic{
		ID: "inv-by-person", Title: "How do I hand out and take back by person?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"hand-out desk", "hand out desk", "by person", "what is she holding", "what is he holding", "collected", "several things", "collected in person", "who has what", "mark returned", "people"},
		Intro:    "The Hand-out desk starts from the person, not from the item.",
		Steps: []string{
			"Open “Hand-out desk”. Type a name to find the person. Tap “Only people holding equipment” to see who still has things.",
			"Tap the person. “What they are holding” lists each thing, since when, the return date, and whether they have confirmed receiving it.",
			"When they bring something back, tap “Mark returned” on its line (change the number if only part came back). Tap “Lost” if it is gone, and give a short reason.",
			"To give things, fill “Hand out”: pick each thing and how many, add another line if needed, then tap “Record that ... collected these”. Read the summary and confirm. It is all recorded together, or not at all.",
			"If they took it from your hands and do not use the app, tick “They collected it in person (no confirmation needed)”. It is then recorded as received at once, on your word.",
			"Or tell the Assistant: “Kemi collected 2 radios and a vest”, “Kemi returned everything”, “what is Kemi holding”.",
		},
		Tip:   "Without the tick, the person is asked to confirm in their own app and the line shows “waiting for them to confirm”. You can undo a hand-out for 10 minutes, and one Undo takes back the whole hand-out.",
		Route: "/(app)/inventoryPeople", RouteLabel: "Open the Hand-out desk",
	}},
	{Topic: model.Topic{
		ID: "inv-return", Title: "How do I take equipment back?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"return", "take back", "gave back", "brought back", "returned", "damaged", "needs service"},
		Steps: []string{
			"In the Assistant type, for example: “Mia returned 3 vests”.",
			"If something came back damaged, choose “Damaged” or “Needs service” when asked.",
			"Or open “Items & stock”, tap “Back” (or “Take back”) on the item, choose the person and the condition.",
		},
		Tip:   "A damaged numbered item (like Radio 14) is not issued again until you mark it serviced.",
		Route: "/(app)/inventoryItems", RouteLabel: "Open Items & stock",
	}},
	{Topic: model.Topic{
		ID: "inv-add", Title: "How do I add stock?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"add stock", "received", "new stock", "restock", "add vests", "delivery", "new item"},
		Steps: []string{
			"In the Assistant type, for example: “add 50 vests”.",
			"For a new item it asks one thing: is it counted in numbers (like vests) or followed one by one (like radios, which are numbered Radio 1, Radio 2...).",
			"Or open “Items & stock” and tap “Add stock” (the + button on the phone).",
		},
		Tip:   "You can tell the Assistant the minimum you want kept; it then warns you when stock runs low.",
		Route: "/(app)/inventoryItems", RouteLabel: "Open Items & stock",
	}},
	{Topic: model.Topic{
		ID: "inv-undo", Title: "I made a mistake. How do I undo it?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"undo", "mistake", "wrong", "reverse", "oops", "took the wrong"},
		Steps: []string{
			"Right after the action, tap “Undo” on the message.",
			"Or tell the Assistant: “undo that”.",
		},
		Tip: "Undo works for 10 minutes. After that, correct it with a stock-take or a new entry: nothing is ever erased from the records.",
	}},
	{Topic: model.Topic{
		ID: "inv-requests", Title: "How do I answer an equipment request?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"request", "requests", "approve", "refuse", "operation needs", "gideon asked"},
		Steps: []string{
			"Open “Requests”. Each one shows the operation, who asked, and how many of each thing are available now.",
			"Tap “Approve and issue”. A box opens with one tick-box, “Also hand these to the person now”. Leave it unticked when the request is for the whole team: the items go to the operation and you hand them to people later. Tick it when the person asked for themselves: the items go straight to them and they confirm on their home screen. Then tap “Approve now”. Or tap “Refuse”.",
			"Or tell the Assistant: “approve request”.",
		},
		Tip:   "What is not available yet is listed in your answer, and the one who asked is told what is still to come. The Assistant always approves to the operation; use the Requests screen to hand to the person.",
		Route: "/(app)/inventoryRequests", RouteLabel: "Open Requests",
	}},
	{Topic: model.Topic{
		ID: "inv-kit", Title: "How do I give everyone on an operation the same kit?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"kit", "kits", "everyone", "roster", "same equipment", "set of equipment"},
		Steps: []string{
			"First make the kit once: tell the Assistant “create kit”, name it (for example Access Control kit) and list what is in it: “vest 1, radio 1, torch 1”.",
			"Then say: “issue the Access Control kit”, and choose the operation.",
			"The summary shows how many people and what is short. If anything is short, nothing is issued until stock is added.",
		},
		Tip: "One Undo reverses the whole kit. Each person is asked to confirm what they received.",
	}},
	{Topic: model.Topic{
		ID: "inv-ready", Title: "How do I know an operation has the equipment it needs?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"ready", "readiness", "enough", "need", "short", "operation equipment", "rule"},
		Steps: []string{
			"Tell the Assistant: “is Rising Sun ready” (use the operation’s name), or open “Reports” and choose the operation.",
			"It sizes what the operation needs from its roster, using your rules (for example “1 radio per 3 people”) and what past operations used.",
			"Each line says what is short, with a button to add stock.",
		},
		Tip:   "Set a rule with the Assistant: “rule: 1 radio for every 3 people”.",
		Route: "/(app)/inventoryReports", RouteLabel: "Open Reports",
	}},
	{Topic: model.Topic{
		ID: "inv-chase", Title: "An operation ended. How do I get the equipment back?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"collect back", "chase", "ended", "still out", "overdue", "returns", "not returned"},
		Steps: []string{
			"When an operation ends you are told how many items are still out.",
			"Tell the Assistant: “how much is back from Rising Sun” to see the progress.",
			"Say “chase the returns”: each person who still holds something is messaged, their team lead is told about overdue items, and the Gideon is told what the operation still holds.",
		},
	}},
	{Topic: model.Topic{
		ID: "inv-stocktake", Title: "How do I count the store?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"stock take", "stocktake", "count", "recount", "check the store", "differences"},
		Steps: []string{
			"Tell the Assistant: “stock take”.",
			"Count one shelf and type what you found: “vest 40, cone 12”.",
			"It compares with the records and explains each difference (what is out with whom). Tap Yes to correct the records.",
		},
		Tip: "Each correction is recorded; nothing is overwritten.",
	}},
	{Topic: model.Topic{
		ID: "inv-find", Title: "How do I find an item or who has it?", Category: catInventory, Audience: forInventory,
		Keywords: []string{"where is", "who has", "find", "search", "locate", "radio 14", "how many left", "light"},
		Steps: []string{
			"Ask the Assistant: “where is radio 14”, “who has radio 14”, or “how many vests are left”.",
			"You can describe what you need: “something to light the venue”.",
			"Or type in the search box on “Items & stock”.",
		},
		Tip:   "For an item held by a person, it also says where that person was last seen and whether that is at the venue.",
		Route: "/(app)/inventoryItems", RouteLabel: "Open Items & stock",
	}},
	{Topic: model.Topic{
		ID: "inv-ask-equipment", Title: "How do I ask for equipment for my operation?", Category: catEveryone,
		Audience: []string{model.AudienceLead, model.AudienceGideon, model.AudienceAccess, model.AudienceQRF, model.AudienceCrowd, model.AudienceSurv, model.AudienceTraffic, model.AudienceAdmin},
		Keywords: []string{"equipment", "request equipment", "need vests", "need radios", "ask guardian", "supplies", "gear", "ask for equipment"},
		Steps: []string{
			"On your home screen, open “Request equipment”. (It shows only if you are on an operation.)",
			"Choose the operation if you are on more than one, pick what you need from the list, set how many, and tap Send.",
			"Or open the Assistant and say: “ask for 10 vests”, or “I need 2 radios”.",
			"The Guardian decides. Your team lead and Gideon are told you asked, and you are told what the Guardian decided.",
		},
		Tip: "You can ask for an operation you are on. Under “My requests” you can see whether it is waiting, approved (with the operation, or handed to you to confirm) or declined.",
	}},
	{Topic: model.Topic{
		ID: "inv-confirm", Title: "I was issued equipment. How do I confirm I received it?", Category: catEveryone, Audience: []string{model.AudienceEveryone},
		Keywords: []string{"confirm equipment", "issued to me", "received equipment", "my equipment", "confirm receipt", "guardian issued"},
		Steps: []string{
			"Open your home screen. A card “Confirm your equipment” shows what was issued to you.",
			"Tap “Confirm” and use your fingerprint (or your phone PIN if your phone has no fingerprint).",
			"To see what you hold, ask the Assistant: “what equipment was issued to me”.",
		},
		Tip: "Only you can confirm it, on your own phone. Return what you were given when the Guardian asks, or when the operation ends.",
	}},
}
