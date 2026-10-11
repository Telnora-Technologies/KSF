# KSF Assistant for every role: plan (draft for owner approval, 2026-10-12)

Nothing here is built yet. No AI (your earlier decision): everything is rules, the real data, and plain-language sentences, so it is predictable, private and free to run.

## Where we are
- The Assistant is Admin-only (`pkg/assistant`, the engine refuses anyone but Admin). It has 23 things: a briefing, 7 look-ups, and actions (create/start/end operations, reset passwords, assign teams, broadcasts, venue pin, zone officer and more).
- It already understands sentences with typos, remembers the conversation, warns before acting, and fills in answers from the sentence.
- The Guide (all roles) answers "how do I..." questions with steps and a "Take me there" button.
- The engine is built so a thing the Assistant can do is one entry (a "flow": questions, a summary, an action or a look-up). Adding roles means adding flows and a permission rule per flow, not rebuilding it.

## The idea: one Assistant, a different brain per role
Same screen, same engine. What it knows, offers and is allowed to do depends on the person's role (and, for team leads and Gideon, their operation). It never offers, and the server never allows, anything the person could not do in the app anyway.

### Rule 1: the server decides, always
Every flow carries "who may use it". The check happens on the server for each message and again when the action is carried out, using the same permission functions the rest of the app uses. A phone that is hacked or out of date cannot get more than the role allows.

### Rule 2: look-ups are limited to what the person may see
A Surveillance officer asking "who has not checked in" gets their own team or nothing, exactly like the app's lists today. Gideon sees his operation. Team leads see their team. Admin and M&E see all.

## What each role gets (first version)

| Role | Briefing ("what needs me") | Look-ups | Actions it does with them |
|---|---|---|---|
| **Everyone** | Where to go, my check-in state, unread items, waiting routine-check requests | My hours and check-ins, my operation and venue, how far I am from the venue, who my team lead and Gideon are | Check in / check out guidance with the exact reason if it would be refused (outside the venue, wrong phone), send a routine check, ask a question to my team lead or Admin, change my own password, report a lost item |
| **Gideon** | Operation health: who is missing, late, open incidents, routine checks owed | Attendance and late by team, incident list and ages, who is nearest to an incident, venue and zone status | Ask a team for a routine check, broadcast to my operation, assign/replace a team lead for my operation |
| **Team leads** (any role with a roster) | My team: who is in, who is late, who is out of the venue | My team's check-ins, locations and routine checks | Ask my team for a routine check, message my team, mark an incident as accepted |
| **Access Control** | Pending entries, VIP visits today, blocked/flagged plates | Look up a VIP, a vehicle, a badge or pass, blacklist match (read-only) | Log a vehicle entry/exit, start a VIP visit |
| **Traffic Unit** | My zone's parked count and state | Zone status, which zones are full, reroute options | Update the parked count, mark a zone FULL and suggest reroutes |
| **Crowd Control / QRF / Surveillance** | Open incidents on my operation, what needs a response | Incident details, nearest responder, log entries | Report an incident (the Assistant asks the questions step by step), accept or update an incident, add a surveillance log line |
| **M&E** | Cross-operation compliance: attendance, routine check rate, response time | Everything in Daily Analytics through sentences ("how was attendance last week?") | Ask for a routine check, export a summary |
| **Transport roles** | My assignment, vehicles and stops today | Assignment status, who is on board | Update my assignment status |
| **Admin** | Everything it does today plus Analytics and secure check-in | Plus: refused check-in attempts, who needs a phone reset | Plus: "reset Una's phone" (with confirmation), turn on required secure check-in guidance |

The first version covers the left three columns of each row for every role; the actions column ships in the stages below, riskiest last.

## What makes it "extremely smart" without AI
1. **Understands you**: typos, short forms ("trf" for Traffic), names of people/operations/zones with near-matches, dates ("tomorrow", "next Friday", "Saturday 6pm"), numbers and words ("twenty"), and Pidgin-style short phrasing for common requests.
2. **Remembers the conversation**: follow-ups ("and yesterday?", "what about Surveillance?", "ask them") already work for Admin; extended to every role.
3. **Starts from your situation**: the opening message is not a menu, it is "You are on Zz Alpha, you are not checked in, the venue is 80 m away" with the right button first.
4. **Explains refusals**: when the server turns a check-in away, the Assistant says why and what to do in one sentence (move closer, set up the fingerprint, ask Admin to reset the phone).
5. **Notices things unprompted** (inside the app, not push): a "needs your attention" strip on the home screen: routine check requested of you, incident aging, team member missing for an hour.
6. **Checks before acting**: every action shows a summary and warnings before the Yes (already built for Admin).
7. **Learns from what people ask**: questions it could not answer are saved (like the Guide's question box) so the owner can see what people ask for most and what to teach it next.
8. **Teaches itself to Guide**: when it cannot do something, it hands over to the Guide's steps with a "Take me there" button instead of a dead end.
9. **Speed**: answers come from the database in milliseconds; no waiting for an AI.
10. **Works on the website and the phone** from the same server rules.

## Build order (each stage tested, committed, not deployed until you say)
1. **Roles foundation**: per-flow "who may use it", the server check, role-aware opening message and briefing for every role; Admin unchanged. Tests prove each role sees only what it should.
2. **Look-ups for everyone**: the "Everyone", Gideon, team lead and M&E look-ups above (read-only, safe).
3. **Safe actions for everyone**: send routine check, ask my team lead/Admin, change my password, check-in help, lost item report.
4. **Role actions, one role family at a time**: Gideon and team leads, then Traffic, Access Control, Crowd Control/QRF/Surveillance, M&E, Transport. After each, a pass on the emulator and a local test with throwaway accounts of that role.
5. **Attention strip and "what people asked"** (item 5 and 7 above).
6. **Phone and website screens**: the Assistant card on every role's dashboard (the route guard entry for every role, the lesson from the Guide bug), and the screen wording per role.
7. **Docs**: endpoints file, Guide text, deploy list, memory.

## Safety rules I will keep
- Nothing that sends to many people, resets a password, or ends something happens without a summary and a clear Yes.
- No role can use an Admin action, ever, even by typing the words for it.
- Never type or show real passwords; temporary passwords are shown once, as today.
- Tested locally with throwaway accounts only, never on the live system.

## Decisions I need from you
1. **Which roles first?** I recommend: stage 1 and 2 for everyone, then Gideon and team leads, then Traffic and Access Control.
2. **Actions for field roles**: should officers (Surveillance, QRF, Crowd Control, Traffic, Access Control) be able to DO things through the Assistant (report an incident, update parked count, log a vehicle), or only look things up and be guided? Doing is more powerful but needs more care. I recommend: look-ups and routine checks first, doing later.
3. **The Assistant card** on every role's dashboard: replace the KSF Guide card with one combined "Guide and Assistant" card, or keep two cards? I recommend one combined card for non-Admin roles.
4. **Language**: English only for now, or also plain Pidgin phrases for the common requests?
