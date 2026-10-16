# Tutor contract (server foundation)

The tutor teaches each role to use the REAL app screens, step by step. The app highlights a real
button, shows one short instruction, waits for the person, then moves on. Each lesson ends with an
easy quiz. There is no pretend mode and no AI: lessons are Go literals on the server
(`pkg/tutor/model/catalog.go`); only each person's place is stored.

All routes need sign-in (plain `AuthMiddleware`). Every response uses the usual envelope
`{ "success": bool, "data": ..., "message": "...", "token"?: ... }`. Errors have `success:false`
and a plain sentence in `message`.

Status codes: 200 ok; 400 a move that is not allowed right now (plain sentence); 403 `only the Admin can do that`; 404 lesson not found OR not meant for this person's role.

## Endpoints (`/api/v1/tutor`)

| Method and path | Purpose | `data` |
|---|---|---|
| GET `/lessons` | lessons for this person, catalog order | array of LessonSummary |
| GET `/lessons/{id}` | one lesson (no quiz answers) plus progress | LessonView |
| POST `/lessons/{id}/start` | start, resume or restart (if done). Idempotent. Pauses any other running lesson | ActiveView |
| GET `/active` | the running lesson's current step or question | ActiveView, or absent/null when none |
| POST `/active/advance` `{action}` | move the lesson | ActiveView |
| POST `/active/answer` `{question, choice}` | answer the current quiz question | AnswerResult |
| POST `/active/stop` | pause (progress kept) | null |
| GET `/next` | what to suggest | `{suggested, offer_first_day, progress_line}` |
| POST `/first-day/offered` | the app showed the first-day offer (never offered again) | null |
| POST `/first-day/dismiss` | the person said no thanks | null |
| GET `/history` | the signed-in person's own started lessons, newest activity first (any signed-in person, plain AuthMiddleware) | `[{lesson_id, title, category, status (in_progress|done), started_at, finished_at|null, steps_done, steps_total, quiz_correct, quiz_answered, minutes}]`. A lesson done and later restarted shows as in_progress with finished_at kept as the last finish; lessons no longer in the catalog are skipped |
| GET `/summary` | Admin only | AdminSummary |

### LessonSummary
```json
{"id":"check-in","title":"Check in and check out","category":"Daily work","summary":"How to check in ...",
 "minutes":4,"status":"new|in_progress|done","steps_done":0,"steps_total":6,"recommended":false}
```

### LessonView
LessonSummary fields plus:
```json
{"steps":[{"id":"card","text":"Find the Attendance card. ...","has_hint":false,"target":"dashboard.attendance_card",
           "target_label":"Attendance card","target_risky":false,"screen":"dashboard","kind":"look"}],
 "questions":[{"index":0,"total":2,"text":"Where do you check in?","choices":["...","..."]}],
 "progress":{"status":"in_progress","step_index":1,"quiz_answered":0,"quiz_correct":0,"started_at":"...","finished_at":null}}
```
`progress` is absent if the person never started. Questions never carry the answer. Step `hint`
text is NOT sent here; only `has_hint`. It arrives with the `hint` action.

### ActiveView
```json
{"lesson_id":"first-day","title":"Your first day in KSF","step_index":1,"steps_total":5,
 "step":{ ...StepView... },
 "phase":"step|quiz|finished",
 "question":{"index":0,"total":2,"text":"...","choices":["...","..."]},
 "score":{"answered":0,"correct":0},
 "hint":"only after the hint action"}
```
`step` is present in phase `step`; `question` in phase `quiz`; `phase:"finished"` is returned by
`advance` when a lesson with no quiz ends (the lesson is then no longer active, so `/active` gives null).

### Advance actions
`next` `back` `skip` `repeat` `hint` `tapped` `arrived`
- `next` / `skip`: move forward from any kind of step. After the last step the phase becomes `quiz` (or `finished` when the lesson has no quiz). In the quiz they are refused (answer the question).
- `tapped`: only when the current step kind is `tap`; else 400 `this step is not completed by tapping`.
- `arrived`: only when the current step kind is `screen`; else 400.
- `back`: previous step (never below 0). From the first question (nothing answered yet) it returns to the last step; once a question is answered it stays in the quiz.
- `repeat`: same view again. `hint`: same view with `hint` set; 400 plain sentence when the step has none.
- It never goes past the end. Unknown action gives 400.

### Answer
Request `{"question":0,"choice":2}` (both required, zero based). Only the current question counts.
```json
{"correct":false,"explanation":"...","correct_choice":1,"correct_text":"...","already_answered":false,"finished":false,"score":{"answered":1,"correct":0}}
```
A wrong answer is never a failure: show `explanation` and `correct_text`, then let the person
continue. Answering an earlier question again returns `already_answered:true` and changes nothing.
Answering the last question marks the lesson done and clears the active lesson (`finished:true`).

### AdminSummary
```json
{"lessons":[{"lesson_id":"first-day","title":"...","done":3,"in_progress":1,"finished_names":["Ann Tester"]}],
 "not_started_people":12,"total_active_people":20}
```
`finished_names` is capped at 30 per lesson.

## Step kinds (what the app must do)

| Kind | Meaning | App behaviour |
|---|---|---|
| `tap` | The person really taps the highlighted thing. Only used for harmless things (open a screen, tab, card, menu). | Highlight `target`; when the person taps it, let the tap happen and send `tapped`. Also offer Skip. |
| `screen` | Arriving at `screen` completes the step. | When the current screen key equals `screen`, send `arrived`. Offer Skip. |
| `look` | Highlight and read. | Show the text; the person taps "Got it"; send `next`. |
| `understand` | Explain only. The thing sends or changes something (or must be typed by the person alone). | Highlight if the target is on screen but do NOT make it tappable through the highlight, and never ask the person to press it. Button: "I understand"; send `next`. |

Step text uses the one verb "tap" (the apps may show it as click on web). Step `screen` and target
`screen` are logical keys: `dashboard`, `settings`, `change_password`, `notifications`, `problems`,
`assistant`, `routine`, `incidents`. `""` means anywhere.

## How a client drives the overlay
1. On sign-in or home: `GET /next`. If `offer_first_day` is true, show the offer, call `POST /first-day/offered`, and if the person accepts, `POST /lessons/first-day/start`; if they say no, `POST /first-day/dismiss`. Otherwise show `suggested` and `progress_line` where it fits.
2. A lesson list screen uses `GET /lessons` (status, steps_done/steps_total, `recommended`).
3. The overlay: poll or fetch `GET /active` on app open, after each action, and on screen change. If null, show nothing.
4. For `phase:"step"`: look up `step.target` in the registry below, find the element for the current platform, highlight it and show `step.text` with Back / Skip / Hint (when `has_hint`) / Stop. Send the action that matches the kind (`tapped`, `arrived`, `next`).
5. For `phase:"quiz"`: show `question`; `POST /active/answer`; show `explanation`; then fetch `/active` for the next question. When `finished:true`, show the score (`score.correct` of `score.answered`) and congratulate. Never show a wrong answer as a failure.
6. Stop button: `POST /active/stop`. Start again later resumes at the saved step.
7. A target the app cannot find on the current screen: show the text without a highlight; the person can still continue.

## Target registry
`Risky` = pressing it sends or changes something, so lessons only ever use it with kind `understand`.

| id | Label | Screen | Platforms | Risky | Where to mark |
|---|---|---|---|---|---|
| header.notifications | Notifications (the bell) | any | web, phone | no | App header, bell icon |
| header.role_switch | Switch Role | any | web, phone | no | Header / account menu role selector |
| header.change_password | Change Account Password | any | web, phone | no | Account menu entry |
| header.logout | Sign out | any | web, phone | no | Account menu entry |
| nav.assistant | Assistant | any | web, phone | no | Main navigation |
| nav.guide | Guide | any | web, phone | no | Main navigation |
| nav.settings | Settings | any | web, phone | no | Main navigation |
| settings.change_password | Change Account Password | settings | web, phone | no | Settings row |
| settings.pin | PIN Lock | settings | phone | no | Phone Settings PIN Lock section |
| settings.switch_role | Switch Role | settings | web, phone | no | Settings row |
| password.save_button | Save (new password) | change_password | web, phone | YES | Change password form Save |
| dashboard.attendance_card | Attendance card | dashboard | web, phone | no | Home, Attendance card |
| dashboard.checkin_button | Check In | dashboard | web, phone | YES | Attendance card button |
| dashboard.checkout_button | Check Out | dashboard | web, phone | YES | Attendance card button |
| dashboard.problems_card | Problems card | dashboard | web, phone | no | Admin home card |
| dashboard.for_you_card | For you card | dashboard | web, phone | no | Home card |
| dashboard.assistant_card | Assistant card | dashboard | web, phone | no | Home card |
| routine.send_button | Send Routine Check | routine | web, phone | YES | Routine Check send button |
| routine.ask_button | Ask for a routine check | routine | web, phone | YES | Routine Check overview ask button |
| incident.report_button | Report an incident | incidents | web, phone | YES | Incident submit button |
| team.my_team | My Team | any | web, phone | no | Navigation / home card |
| chat.open | Chat | any | web, phone | no | Navigation |
| admin.operations_tile | Operations | dashboard | web, phone | no | Admin home tile |
| admin.problems_tile | Problems | dashboard | web, phone | no | Admin home tile |
| admin.users_tile | Users | dashboard | web, phone | no | Admin home tile |
| admin.broadcast_tile | Broadcast | dashboard | web, phone | no | Admin home tile |
| problems.tab_open | Open tab | problems | web, phone | no | Problems page tab |
| problems.tab_seen | Seen tab | problems | web, phone | no | Problems page tab |
| problems.tab_closed | Closed tab | problems | web, phone | no | Problems page tab |
| problems.tab_settings | Settings tab | problems | web, phone | no | Problems page tab |
| problems.check_now | Check now | problems | web, phone | YES | Problems page button |
| problems.today_section | Today summary | problems | web, phone | no | Top of Problems page |
| problems.finding_card | A problem on the list | problems | web, phone | no | First problem card |
| assistant.input | Assistant message box | assistant | web, phone | no | Assistant text box |
| assistant.mic | Microphone | assistant | phone | no | Assistant microphone button |
| assistant.reply | Assistant summary | assistant | web, phone | no | Latest reply / plan bubble |
| assistant.yes_button | Yes | assistant | web, phone | YES | Yes under a plan summary |

The registry itself is `Targets` in `pkg/tutor/model/targets.go` (the `Where` field has the note for
the UI developer). It is not served by an endpoint yet; the apps carry the ids.

## Starter lessons
| id | Audience | Steps | Quiz |
|---|---|---|---|
| first-day | everyone | 5 | 2 |
| change-password | everyone | 5 | 1 |
| check-in | traffic_unit, access_control, surveillance, crowd_control, quick_response, gideon, team_lead | 6 | 2 |
| admin-problems | admin | 6 | 2 |
| admin-assistant | admin | 5 | 2 |

Audience uses the Guide's own logic (`guide/usecase.Audiences`), so a person sees the same
role-specific content in the Guide and the tutor. A person with no roles sees only the
`everyone` lessons.

## How to add a lesson
Add a literal to `Lessons` in `pkg/tutor/model/catalog.go` (or `Lessons = append(Lessons, ...)` in an
`init()` in a new file, like the Guide catalog does):
```go
{
    ID: "my-lesson", Title: "...", Category: "...", Summary: "One plain sentence.", Minutes: 3,
    Audience: []string{guideModel.AudienceAdmin},
    Steps: []Step{
        {ID: "a", Kind: KindTap, Target: "nav.guide", Text: "Tap “Guide”."},
        {ID: "b", Kind: KindUnderstand, Target: "dashboard.checkin_button", Screen: "dashboard", Text: "..."},
    },
    Quiz: []Question{{Text: "...", Choices: []string{"a", "b"}, Correct: 0, Explanation: "..."}},
},
```
Rules (enforced by `ValidateCatalog()` in the tests): unique ids; 1+ steps; text 1 to 220 chars; hint at
most 220; kind is tap/screen/look/understand; a set target is registered and its screen matches the
step screen; `tap` needs a non-risky target; a risky target needs kind `understand`; `screen` needs a
screen; 1 to 3 quiz questions with 2 to 4 choices, a valid `Correct` and an explanation; audience
non-empty and made of known constants; minutes 1 to 15; never write "click" in step text. Need a new
target? Add it to `Targets` and mark it in the apps.

## Tables
- `tutor_progress`: id, user_id (index), lesson_id varchar(60), status varchar(12) in_progress|done, step_index, quiz_answered, quiz_correct, started_at, finished_at null, updated_at; unique (user_id, lesson_id).
- `tutor_profile`: id, user_id (unique), active_lesson_id varchar(60), first_day_offered_at null, first_day_dismissed bool, updated_at.
Both auto-migrate in the module init (additive).

### Finance targets (Finance holders only)
Screen keys: `fin-money-in`, `fin-payments`, `fin-receipts`, `fin-advances`, `fin-ledger`, `fin-accounts`, `fin-budgets`, `fin-reconcile`, `fin-reports`, `fin-warnings`, `fin-documents`, `fin-setup` (plus `dashboard` and `assistant`). Registry: `pkg/tutor/model/targets_finance.go`; web `extra_finance.ts` + `data-tour` in `web/src/pages/finance/*`; phone `extra_finance.ts` + `<TourTarget>` in `frontend/src/features/finance/*` (the Finance `Sheet` hosts the tutor overlay).

| id | Screen | Risky |
|---|---|---|
| fin.balances, fin.receipts_card | dashboard | no |
| fin.add_money_button | any (Home and Money in) | no |
| fin.record_payment_button, fin.give_advance_button | any (Home and the page) | YES |
| fin.accounts_list | fin-accounts | no |
| fin.moneyin_amount, fin.moneyin_category, fin.receipt_number | fin-money-in | no |
| fin.moneyin_save | fin-money-in | YES |
| fin.payment_receipt_photo | fin-payments | no |
| fin.payment_save | fin-payments | YES |
| fin.ledger_filters | fin-ledger | no |
| fin.ledger_reverse | fin-ledger | YES |
| fin.budget_bars, fin.church_releases_tab | fin-budgets | no |
| fin.reports_tabs | fin-reports | no |
| fin.close_month_button | fin-reports | YES |
| fin.advances_list | fin-advances | no |
| fin.accept_report | fin-advances | YES |
| fin.count_cash, fin.bank_check | fin-reconcile | no |
| fin.warnings_list, fin.afford_tool | fin-warnings | no |
| fin.warning_understood | fin-warnings | YES |
| fin.documents_list | fin-documents | no |
| fin.issue_document | any | YES |
| fin.confirm_link | fin-documents | YES |
| fin.receipt_rules | fin-setup | no |
