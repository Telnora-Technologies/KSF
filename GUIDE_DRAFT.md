# KSF Guide: draft for approval

A "Guide" inside the app that welcomes each person by name, tells them where they stand today, and teaches them how to do things. **No AI.** Every word comes from guides we write ourselves, so it cannot make things up.

Status: DRAFT 1 (2026-10-10). Nothing is built yet. The step wording below is an outline from the app's real button names; I will check each step against the actual screen on the emulator before it goes live.

---

## 1. The greeting (built from real information about the person)

Shown at the top of the Guide, and as a small card on the home screen the first time they open the app each day.

| Situation | What it says |
|---|---|
| On a running operation, not checked in | "Welcome back, Daniel. Today you are on **Ops Michael**, in **Access Control**. You have not checked in yet." + button **Check in** |
| Checked in | "Welcome back, Daniel. You are on **Ops Michael** (Access Control). Checked in at 8:02 am. Your team lead is **Sarah**." |
| Team lead | "You lead the **Access Control** team on Ops Michael. 4 of 6 people have checked in." |
| On more than one operation | Lists them, and says KSF will ask which one when they check in |
| On no running operation | "You are not on a running operation right now. Ask your team lead or Admin to add you." |
| Gideon / Admin / M&E | A short line for their job (for example "You command Ops Michael. 12 people on the roster, 9 checked in.") |

Information used: first name, running operation(s) from the roster, role, check-in status today, team lead, team size and check-in count (leads only). Nothing private about other people is shown.

## 2. Ways to ask

1. **Tap a topic.** Only topics that apply to the person's role are shown.
2. **Type a question.** The Guide matches keywords to our guides ("how do I check out" finds "Check out").
3. **"About me" questions**, answered from live data: "Am I checked in?", "Which operation am I on?", "Who is my team lead?", "Who is on my team?"
4. **No answer?** It says "I don't have a guide for that yet", offers to message the team lead or Admin, and saves the question so we learn what to add.

Every guide: short numbered steps, plus a **Take me there** button that opens the right screen.

## 3. Proposed guides for the first release

### Everyone
1. How do I check in? (Home, **Check In** card; allow location; what it records)
2. How do I check out? (what stops, hours worked)
3. How do I send a routine check? (**Send Routine Check**, choose **All OK** or **Issue**, short note, send; who is told on an Issue)
4. Someone asked me for a routine check. What do I do? (red banner, send one, 48 hours)
5. How do I turn on notifications? (Settings, **Notifications**; phone settings; allow auto-start and battery "Unrestricted")
6. How do I allow my location "all the time"? (why, where to tap)
7. I get no notifications. What do I do? (clear KSF data, sign in again)
8. How do I change my password? (Settings, **Change Password**)
9. How do I change my PIN? (Settings, **Change PIN**)
10. How do I switch role? (Settings, **Switch Role**, or the role switch at the top)
11. How do I use the Operation Map? (venue, how far you are, what you can and cannot see)
12. Why can't I see something? (plain explanation of who sees what)
13. How do I see and open my notifications? (bell, tap to open the detail)

### Team leads
14. How do I ask someone for a routine check? (one person or my team)
15. How do I see my team? (**My Team**)
16. How do I see who has checked in? (**See who has checked in**)
17. How do I find a person? (**Where is...?** search on the Operation Map)

### Traffic Unit
18. How do I update the count in my zone? (Zone Status, **Update count**; you may enter more than capacity, your team lead is told)
19. How do I mark my zone full, and reopen it? (**Mark full** / **Reopen**, naming zones to send cars to)
20. My zone is over capacity. What now? (what "OVER by" means; who is alerted)
21. Team lead: how do I assign officers to zones and create a zone? (**Assign Team**, **Create Zone**)

### Access Control
22. How do I log a vehicle going in or out? (**Vehicle Log**)
23. How do I report an incident? (**Report Incident**)
24. How do I alert QRF? (**Escalate**)
25. How do I use the VIP directory and Lost & Found? (**Manage VIPs**, **Lost & Found**)

### Surveillance
26. How do I log a report, alert QRF and track my reports? (**Report**, **Alert QRF**, **My Reports**)

### Crowd Control
27. How do I file a report and use the Incident Log? (**Reports**, **Incident Log**)
28. How do I send an alert, an emergency push or a broadcast? (**Alerts**, **Emergency Push**, **Broadcast**)

### QRF
29. How do I file a report, read broadcasts and use the Central Map? (**Report**, **Broadcasts**, **Central Map**)

### Gideon, Admin and M&E (second release)
Broadcast, emergency, events; users, operations and shifts (Admin); check-ins, routine checks, My Team (M&E). I would write these after the first release is tested.

Total for the first release: about 29 guides.

## 4. How it would work

- **Server:** one place that holds the guides and works out the greeting for the signed-in person. Guides live on the server, so we can correct wording **without a new APK**.
- **Phone and web:** a **Guide** button on the home screen and the Guide screen. The phone part needs a new APK (1.0.4); the web part does not.
- **Language:** English first. Pidgin or Hausa can be added later as extra versions of each guide.
- **Safety:** the Guide only reads the person's own information. It never shows other people's details.

## 5. What I need from you

1. **Approve or change the guide list** above (add, remove, rename).
2. **A name:** "KSF Guide", or a person's name.
3. **Placement:** a Guide button on the home screen, plus the greeting card the first time someone opens the app each day. OK?
4. **Team lead greeting:** show "4 of 6 people have checked in"? (It shows a count only, no names.)
5. **Gideon / Admin / M&E:** second release, or include them now?

## 6. What happens next

After you approve: I write the real step-by-step text from the actual screens, build the server part and the screens, test with test accounts on the emulator, and deploy (backend and web first, then a new APK).
