# Assistant smarts plan: edit and reason (2026-10-12)

Status: PLAN ONLY. Owner asked (2026-10-12): when someone uses speech to text or plain typing, the Assistant should be able to EDIT
(take corrections) and REASON (work things out), be very smart and intelligent, for every role.

## The one decision that shapes everything
On 2026-10-11 the owner REJECTED AI for the Assistant. This plan therefore gets as close to "reasoning" as rules can, and says plainly where
rules stop. If the owner ever changes their mind, Part F is a separate, optional add-on. Nothing in A-E needs it.

## What "edit" means (A, B)
A. Fix it before sending (voice and typing)
 - After speech, the words sit in the box to be fixed (built). New: spoken clean-up on the server side of the phone/web: filler words
   (um, uh), spoken numbers (twenty, two hundred), spoken punctuation ("comma", "new line", "full stop"), and spelled names ("Mia O B I").
 - Under the box, "I understood:" chips show what the Assistant picked out (item, number, person, date). Tap a chip to change just that.
B. Fix it in the middle of a task (the main gap today)
 - Corrections in plain words at any time before Yes: "change the date to Friday", "make it 20", "no, Tom not Mia", "add Sam too",
   "remove the radio", "go back", "start again", "actually cancel that".
 - The Assistant applies the change to the answers collected so far, says what it changed ("Done: the date is now Friday 16 Oct"), and shows
   the new summary again. No need to restart the whole question list.
 - After it is done: "change that" amends what it just did where the system allows (undo window, action date or owner, meeting time),
   otherwise it says honestly that it cannot and offers the nearest safe alternative.

## What "reason" means with rules (C, D, E)
C. Explain itself ("Why?")
 - A Why? button on every summary and every refusal: the facts and rules it used, in plain words ("I asked because a venue pin is needed to
   check people in", "this clashes because Mia is on Rising Sun until 6 pm", "only the Admin approves letters").
 - Also answers typed "why did you ask that", "why was my check-in refused", "why can't I see X".
D. Think before acting
 - Clarify instead of guessing: when a name, item or date could mean two things it offers the two as buttons and says why it is asking.
 - Check consequences and say them first (already started: warnings): stock that would run out, clashes, a person already on another team,
   an operation that has ended, a letter still waiting for the Admin, an action that will be overdue before the meeting.
 - Offer the better option: nearest free time, who else is free, what is short and what could be substituted, the likely person.
 - Remember the conversation: "them", "that one", "again", "and traffic only" (exists) extended to corrections and follow-ups.
E. Do several things from one sentence
 - Compound requests: "write the minutes and send the decisions to the team", "issue a radio and a vest to Mia and note it on the file".
   The Assistant splits it into steps, shows ONE plan ("1. File minutes. 2. Send notice to Rising Sun people."), asks only what is missing, and
   one Yes runs the steps in order, stopping and saying so if a step fails.
 - Conditional hints: "if radios are short, tell me" becomes a watch it checks and reports at the next opening.

## How it is built (still rule-based)
 - A correction grammar in pkg/assistant: field names and synonyms per flow, verbs (change, make, set, no, not, instead, add, remove, also),
   reusing the existing sentence reader (understand()) so a correction is read like any answer, then re-validated by the field's Check.
 - Flows get an optional `Explain` function (the "why" text) next to Summary; a shared set of reason templates for refusals.
 - A small planner for compound sentences: split on "and/then/also/after that" only when each part matches a flow; steps run through the
   same Execute functions the screens use (so permissions and audit stay exactly as now).
 - The phone/web clean-up layer for speech (numbers, punctuation, fillers, spelled names) lives in one shared function on each side.
 - Everything is checked on every message server-side by the same role rule (flowDef.Who). Nothing new can bypass it.
 - Every unknown or misunderstood sentence is logged (already: "what people asked that I could not answer") so the Admin can see gaps and I
   can add phrases.

## Build order
 1. Correction engine (B) + "I understood" chips (A) + tests (the biggest visible change).
 2. Why? (C) for the ten most used flows, then all.
 3. Clarify and offer-better-option (D).
 4. Voice clean-up layer on phone and web (A) + mic on the Secretary's minutes box (spoken "new line", "next action").
 5. Compound plans (E).
 6. Test set: about 200 sentences per role with typos, spoken-style noise and corrections; a pass rate printed in the tests; fix what fails.
 7. Emulator and browser pass, new APK.

## Honest limits
 - Rules understand what we have taught them. A sentence nobody foresaw is not understood; it is handed to the Guide, logged, and a menu is
   offered. This gets smaller every time we add phrases, but it never reaches "understands anything".
 - Speech to text itself comes from Google/Chrome and will mishear names; the fixes above make corrections quick, not unnecessary.

## Part F (ONLY if the owner changes their mind about AI)
 - An optional, switch-off-able helper that is asked only about sentences the rules could not understand, and returns a suggested flow with
   filled answers. It would still show the same summary and need Yes. It has a running cost per question, sends the sentence to an outside
   service (privacy, especially for Restricted minutes), and can be wrong in ways rules cannot. The owner decides; not planned for build.

## Questions for the owner
 1. Corrections and Why? for ALL roles (suggested), or Admin + the four permanent roles first?
 2. Is "one Yes for several steps" acceptable, or do you want a Yes at each step for anything that sends messages?
 3. Should the Assistant ever act on a standing instruction ("every Monday remind me about open actions")? (Suggested: not yet.)
