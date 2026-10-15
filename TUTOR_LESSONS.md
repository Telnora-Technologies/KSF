# KSF tutor: the lessons

Generated from the catalog (pkg/tutor/model/catalog*.go). Every step uses the real words on the real screens. A step that sends or changes something is explain-only: the person is never asked to press it. Each lesson ends with a short, kind quiz.

| Lesson | Who it is for | Steps | Questions | Minutes |
|---|---|---|---|---|
| Your first day in KSF (`first-day`) | everyone | 5 | 2 | 3 |
| Change your password (`change-password`) | everyone | 5 | 1 | 2 |
| Check in and check out (`check-in`) | traffic_unit, access_control, surveillance, crowd_control, quick_response, gideon, team_lead | 6 | 2 | 4 |
| Watch for problems (`admin-problems`) | admin | 6 | 2 | 5 |
| Do things with the Assistant (`admin-assistant`) | admin | 5 | 2 | 4 |
| Run your operations (`admin-operations`) | admin | 6 | 2 | 5 |
| Put people on an operation (`admin-roster`) | admin | 7 | 2 | 5 |
| Look after your users (`admin-users`) | admin | 6 | 2 | 5 |
| Send a broadcast (`admin-broadcast`) | admin | 6 | 2 | 4 |
| Change what the system watches (`admin-checks`) | admin | 7 | 2 | 5 |
| Your morning view (`admin-morning`) | admin | 5 | 2 | 4 |
| Teach the app to your people (`admin-tutor`) | admin | 5 | 2 | 3 |
| Audit trail and who is online (`admin-audit-and-people`) | admin | 5 | 1 | 3 |
| Read your notifications (`notifications`) | everyone | 5 | 2 | 3 |
| Chat with your people (`chat`) | everyone | 5 | 2 | 4 |
| Send a routine check (`routine-check`) | traffic_unit, access_control, surveillance, crowd_control, quick_response, gideon, team_lead | 5 | 2 | 4 |
| Report an incident (`report-incident`) | access_control, surveillance, crowd_control, quick_response, traffic_unit | 6 | 2 | 4 |
| See your team (`my-team`) | traffic_unit, access_control, surveillance, crowd_control, quick_response, team_lead | 5 | 2 | 3 |
| Ask your team for a routine check (`lead-ask-routine`) | team_lead, gideon | 5 | 2 | 4 |
| Message your team (`lead-message-team`) | team_lead, gideon | 5 | 2 | 3 |
| Ask for equipment for your team (`ask-equipment`) | team_lead, gideon | 5 | 2 | 3 |
| See who has checked in (`who-checked-in`) | team_lead, gideon, monitoring_evaluation | 5 | 2 | 3 |
| Run your operation as Gideon (`gideon-day`) | gideon | 7 | 2 | 6 |
| Keep your parking zone up to date (`traffic-zone`) | traffic_unit | 6 | 2 | 5 |
| Read the Analytics page (`me-analytics`) | monitoring_evaluation | 5 | 2 | 5 |
| Plan a meeting (`sec-meetings`) | secretariat, admin | 6 | 2 | 4 |
| Write the minutes (`sec-minutes`) | secretariat, admin | 6 | 2 | 4 |
| Write and send a letter (`sec-letters`) | secretariat, admin | 6 | 2 | 4 |
| Take attendance and roll calls (`sec-attendance`) | secretariat, admin | 6 | 2 | 5 |
| The letter book and finding records (`sec-find-and-register`) | secretariat, admin | 5 | 2 | 4 |
| Give equipment out and take it back (`inv-issue-and-return`) | inventory | 6 | 2 | 4 |
| Add stock to the store (`inv-add-stock`) | inventory | 6 | 2 | 3 |
| Answer equipment requests (`inv-requests`) | inventory | 5 | 2 | 3 |
| Get equipment back after an operation (`inv-collect-back`) | inventory | 5 | 2 | 3 |
| Your Finance desk (`fin-desk`) | finance | 6 | 2 | 4 |
| Record money that comes in and give a receipt (`fin-money-in`) | finance | 6 | 2 | 5 |
| Pay someone and keep the receipt (`fin-payment`) | finance | 6 | 2 | 5 |
| Give an advance and get it back (`fin-advance`) | finance | 7 | 2 | 6 |
| Fix a mistake: reversals, never deletes (`fin-reversal`) | finance | 5 | 2 | 4 |
| Budgets and the church allocation (`fin-budgets`) | finance | 6 | 2 | 5 |
| Count the cash and check the bank (`fin-count-and-bank`) | finance | 6 | 2 | 5 |
| Close the month and the report for Koinonia Global (`fin-month-close`) | finance | 5 | 2 | 5 |
| Warnings: what they mean and what to do (`fin-warnings`) | finance | 5 | 2 | 5 |
| Receipts, vouchers and slips (documents) (`fin-documents`) | finance | 5 | 2 | 4 |
| Use the Assistant for money (`fin-assistant`) | finance | 6 | 2 | 4 |

Total: 45 lessons (34 + 11 Finance).

## Finance lessons: who sees them

The 11 `fin-*` lessons are for the Finance role (the Faithful Steward) ONLY. The Admin and everyone else see nothing about them: they are not in the lesson list, `GET /lessons/{id}` and start answer the same plain "that lesson was not found" as for a lesson that does not exist, they are left out of the history of anyone who is not a holder, and the Admin's progress report (`/summary`, and the Assistant's "who has finished the lessons") leaves out the lessons AND the holders' progress on them, including the "not started" count. The Assistant's sentence reader skips Finance lessons for everyone who does not hold the role, so "teach me how to record a payment" from anyone else starts nothing and names nothing. Steps that would write money (Record a payment, Give an advance, Reverse, Close this month, Accept the report, Understood, issuing a document, Review and save) are explain-only. Tests: pkg/tutor/usecase/tutor_finance_test.go and pkg/assistant/usecase/sentences_tutor_finance_test.go.

Note (2026-10-15, owner decision): the `fin-advance` lesson teaches that advances are recorded by the Steward only. The Steward records the advance when the cash is handed over (open at once), records the person's report for them, then accepts it or sends it back. The person confirms nothing and is sent no reminder, and there is no "My advances" card or tour target for anyone.
