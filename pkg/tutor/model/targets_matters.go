package model

// Tutor target for the microphone on the Secretary's minutes text box.
// The same id is listed in web/src/components/tutor/extra_office.ts and frontend/src/features/tutor/extra_office.ts.

func init() {
	Targets = append(Targets, Target{ID: "sec.minutes_mic", Label: "Microphone (minutes)", Screen: "sec-minutes", Platforms: bothPlatforms, Where: "Secretary minutes text box, the microphone button"})
}
