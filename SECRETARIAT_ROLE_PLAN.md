# Secretariat role (the Secretary) - plan, 2026-10-12

Status: PLAN ONLY. Nothing built. Awaiting the owner's approval of the defaults below.

## What it is
A new PERMANENT role, like M&E and Inventory: not tied to an operation, granted by Admin on an account in Role Assignment.
The person who holds it is "the Secretary". It is the force's memory and paperwork: meetings, minutes, decisions,
action items, letters and circulars, the correspondence register, and the operation file. Smart, with NO AI (same
rule-based engine as the other Assistants), easy, and never cumbersome: the Secretary types plain lines and the
system does the formatting, numbering, chasing and filing.

No money anywhere. Nothing is ever deleted: a record is "withdrawn" with a reason and stays in the history.

## The one idea that makes it special: "Write it once, it runs itself"
The Secretary types or dictates (phone keyboard) what happened, in plain lines. The system turns it into finished
documents AND live follow-up. Three examples:

1. Minutes in 60 seconds
   Open the Assistant, say "minutes", pick the meeting, type lines like:
     present: Gideon Obi, Mia Obi, ...        (typed names matched to real accounts, typo tolerant)
     decided: use Lekki gate for Rising Sun
     action: Mia - confirm radios - Friday
   Result: a formatted, numbered minutes document (KSF/MIN/2026/0007), the attendance list, each decision filed,
   and every action created with an owner and a deadline. The owners are told in their app straight away.

2. Actions that chase themselves
   Every action has an owner and a date. Due tomorrow -> a nudge. Overdue -> the owner is chased, then their team
   lead or Gideon is told, then it shows on the Secretary's morning view. Owner taps Done (with an optional note).
   "What is still open from the last meeting" is one sentence away. (Same engine pattern as Inventory's collect-back chase.)

3. Letters and circulars from the records
   "letter to the Gideon of Rising Sun about the venue change" picks a template, fills operation name, dates,
   venue, names from the real records, numbers it (KSF/OUT/2026/0042), and shows a clean printable page with the
   force letterhead. Approval step: the Secretary drafts, Admin (or the signatory the owner names) approves, only
   then it is numbered, sealed and sent. A circular goes to a chosen audience (all, a role, an operation) as a notice.

## The smart features (ten, all rule-based, no AI)
1. Minutes builder (above): plain lines in, formatted minutes + decisions + actions out.
2. Action tracker with chase and escalation (above), per-person and per-meeting views.
3. Letter and memo builder: templates (invitation, notice of meeting, reminder, commendation, query, circular,
   operation order), auto reference numbers, approve-then-seal, printable/PDF on the web, share on the phone.
4. Notices with read receipts: after a circular is sent, "who has not read it" is a live list, with one tap to
   remind only those people. Admin sees the same.
5. Meeting planner with clash check: before a meeting is set, it checks the people against running operations,
   approved leave/shifts and other meetings ("Gideon Obi is on Rising Sun until 6 pm"), and suggests the nearest
   free time. Invitations go out; each person taps Coming / Cannot come (+ a reason); the Secretary sees who is in.
6. Correspondence register: every letter in and out in one numbered book (from, to, subject, date, status:
   received / with whom / answered / closed). "Waiting for a reply" and "unanswered for 7 days" lists, with a
   one-tap reminder. Incoming mail is logged by typing one line or snapping a photo of the letter.
7. Ask-the-records search in everyday words with typo tolerance: "what did we decide about the Lekki gate",
   "letters to the police", "who was at the March meeting". Searches minutes, decisions, actions, letters, notices.
8. The Operation File, one tap: when an operation ends (or any time), the system assembles a clean pack from what
   already exists: summary, dates and venue, roster and team leads, attendance, incidents and how they closed,
   routine checks, equipment still out, notes. Printable on the web. Years later, "show me the Rising Sun file".
9. The Secretary's morning view: today's meetings, actions due and overdue, letters waiting for approval, replies
   awaited, operations starting this week, and anything the system noticed ("two actions from Tuesday have no
   owner").
10. Standing agenda memory: an item left open or deferred in one meeting is offered for the next agenda
   automatically, and recurring meetings (weekly briefing) are created once.

## Who sees what (privacy first)
- The Secretary sees all records of the Secretariat, names of accounts for invitations, and the Operation File
  (which is built only from data the Admin already sees). The Secretary does NOT see passwords, member private
  details or workforce records beyond name and role, and cannot assign roles or run operations.
- Admin sees everything and can approve letters, withdraw records, and reset anything.
- Everyone else sees only what is addressed to them: invitations, actions assigned to them, notices sent to them.
- Confidentiality tag on a minute or letter: Normal, Restricted (named people only), Admin only. Restricted
  records and who opened them are logged.
- Every change is recorded (who, what, when). Nothing is erased.

## Assistant for the Secretary (like the Guardian's)
One-sentence flows: minutes, add action, "what is open from Tuesday", letter to X about Y, circular to a role or
operation, set a meeting, who read the notice, remind the ones who have not, log incoming letter, find ..., show
the Rising Sun file, morning view. Each shows a summary and a Yes before anything is sent. "Undo" for 10 minutes.
Admin gets the same flows (Admin is the approver).

## How it is built (same proven pattern as Inventory)
Backend `pkg/secretariat` (model, usecase, api, init). Tables (additive, created at start-up): sec_meetings,
sec_meeting_people, sec_minutes, sec_decisions, sec_actions, sec_documents (letters, memos, circulars, with number
and status), sec_document_templates, sec_register (correspondence), sec_notices, sec_notice_reads, sec_counters
(reference numbers per kind and year). New role row `secretariat` seeded at start-up; AuthMiddlewareAdminOrSecretariat
for the Secretary's tier, plain AuthMiddleware for the tier everyone uses (my actions, my invitations, my notices).
Hooks: operation end -> offer the Operation File; notifications for invitations, actions, notices. Guide topics
(about 10) and Assistant flows (about 14), tests in the same style.
Web: Secretariat layout (role selector, switcher, dashboard, meetings, minutes, actions, letters, register,
notices, files) plus an "Actions for you / Invitations / Notices" card on every working role's dashboard.
Phone: same screens, rolePermissions + canAccessScreen guard (lesson learned) + routes, then APK 1.0.8.

## Build order (each stage tested on local MySQL, committed, nothing deployed until you say)
1. Role + foundation: role wiring, tables, reference numbers, meetings, invitations, replies, clash check.
2. Minutes builder + decisions + action tracker with chase and escalation, notifications.
3. Letters, templates, approval and sealing, circulars, notices with read receipts and "remind the rest".
4. Correspondence register, ask-the-records search, standing agenda memory, recurring meetings.
5. Operation File (pack) and the morning view.
6. Assistant flows + Guide topics for the Secretary and for everyone receiving actions/notices.
7. Web screens, then phone screens, then emulator pass, APK 1.0.8.

## Defaults I will use unless you say otherwise (please confirm or change)
1. Letters need Admin approval before they are numbered and sent (the Secretary drafts). Alternative: the
   Secretary may send circulars directly and only formal letters need approval.
2. Who may be told "action assigned to you": any active account.
3. Letterhead: force name and logo from the existing logo file, plain and printable; the signatory's name is the
   Admin's. You can send me the exact letterhead wording later.
4. Reference format: KSF/MIN|OUT|IN|CIR/2026/0001.
5. Meetings may include external guests as typed names (no account), recorded in minutes only.
6. Photos of incoming letters are stored like other media uploads.
7. No AI. Typos and everyday words are handled by rules, like the Inventory search.

## Questions only you can answer
- Does the Secretary also keep the force's formal document library (constitution, policies, standing orders)? I
  suggest yes: a read-only Library every role can open, only the Secretary and Admin can add to.
- Should the Secretary be able to schedule things for the Gideons (briefings before an operation)? I suggest yes.

## OWNER DECISIONS 2026-10-12
- 'Your defaults, build all.' The Secretary WORKS WITH ADMIN and ANSWERS TO ADMIN, NOT to Gideon: Gideons cannot assign, approve or direct the Secretary; overdue-action escalation goes to the ADMIN (not to Gideon/team lead); letters and the Secretary's drafts are approved by Admin only. Gideons may still be INVITED to meetings and receive notices/actions like any account. Document Library: yes (every role reads, Secretary + Admin add).

## ADMIN RECEIVES ONLY (owner decision 2026-10-14, supersedes the 2026-10-12 "answers to Admin" lines above)
- The Secretariat is the Secretary's alone. The Admin is NOT a Secretariat user: every `/api/v1/secretariat` route except the "receive" ones is Secretary only (plain 403 "Only the Secretary can do that."); the Assistant refuses the Admin's Secretariat requests with one sentence; the Admin Secretariat tile/sidebar entries are removed from the screens.
- The Admin RECEIVES, like everyone else: notices, circulars, meeting invitations, actions and reminders addressed to them (home "For you" card, notifications, Assistant look-ups "what notices did I get", "my meetings", "my actions").
- Letters: the Secretary SENDS DIRECTLY. No approval step, no "waits for your approval" notification, no approve/return buttons. Old approve/return routes answer 410. Letters an older version left awaiting become drafts ready to send.
- No Secretariat oversight goes to the Admin: no weekly digest, no overdue-action escalation (these go to the Secretary). "Admin only" confidentiality means the writer and the people named.
- Announcements: the Secretary may send a Notice (to everyone, a role or an operation, with read tracking) AND an ordinary Broadcast Hub message to everyone (never an emergency alert). She sees receipts and recalls only her own.
- Admin sees none of the Secretariat's numbers (owner decision 2026-10-15, done): the problem checks "letters nobody holds" and "actions nobody owns", the morning summary lines about overdue actions and letters waiting for a reply, the Insights measures (actions created, overdue actions, letters sealed, roll calls), the briefing line "action(s) given out in meetings are overdue", and the roll calls and Secretariat audit lines in the Operation record were all removed from the Admin. The Admin only receives (notices, letters, invitations, actions, reminders sent to them).

## Acting role (hat), 2026-10-15
A person who holds Secretariat and another role (Admin, Inventory ...) gets the Secretary's Assistant, Guide and lessons only while the Secretariat hat is on (`X-Acting-Role: secretariat`). In the Admin hat they get the Admin's one-line Secretariat refusal; in the Secretariat hat the Admin's and the Guardian's things are refused. No header means today's behaviour. Detail: ALL_ENDPOINTS.md, "Acting role (hat)".
