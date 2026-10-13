package usecase

// Guide for the step-by-step lessons (the tutor).

import "github.com/ksf-service/pkg/guide/model"

func init() {
	catalog = append(catalog,
		guideTopic{Topic: model.Topic{
			ID: "learn-with-tutor", Title: "How do I learn the app step by step?", Category: catEveryone, Audience: forEveryone,
			Keywords: []string{"learn the app", "teach me", "lesson", "lessons", "tutorial", "tutor", "step by step", "train me", "training", "learn how to use", "show me around", "walk me through"},
			Intro:    "The lessons show you the real buttons, one step at a time. Each lesson takes a few minutes and ends with a few easy questions. You cannot break anything: a wrong answer only shows you the right one.",
			Steps: []string{
				"Open the Assistant and say “teach me”. It lists the lessons for your role and suggests the one to start with.",
				"Tap a lesson, or say what you want, for example “teach me how to check in”.",
				"Follow the highlighted button on the screen. The card tells you what to do. Lessons only ask you to tap harmless things; for anything that sends or changes something, the lesson explains it and you do it yourself when you are ready.",
				"Say “next” to carry on, “repeat” to hear the step again, “back” to go back one step, “hint” if you are stuck, or “stop” to pause. Your place is saved, so you can carry on later.",
				"At the end, answer the quick questions by tapping, or by saying a, b or c. Then the Assistant tells you your score and suggests the next lesson.",
				"To see how you are doing, ask “how am I doing?”.",
			},
			Tip:   "No time now? Say “stop”. When you say “teach me” again and tap Continue, you start from where you stopped.",
			Route: "/(app)/dashboard", RouteLabel: "Open my home screen",
		}},
	)
}
