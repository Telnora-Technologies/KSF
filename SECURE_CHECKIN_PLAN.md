# Secure check-in plan (draft for owner approval, 2026-10-11)

> **Superseded 2026-10-15: check-in is location-only (the one-device part was restored 2026-10-16, see the note at the bottom).** Owner decision: no fingerprint, no PIN prompt, no registered phone. Check-in and check-out only need the person to be inside the operation's venue circle (Part A below, plus the fake-location and weak-GPS refusals). Part B (registered phone, fingerprint/PIN) and the Admin "Reset phone" are removed: the server ignores `device_id` / `unlock_method` from older apps (1.0.6-1.0.10), never registers or compares phones, and `REQUIRE_SECURE_CHECKIN` is ignored. The `user_devices` table stays but is unused. The old reset routes answer 410. The "Confirm your equipment" fingerprint/PIN unlock is a different feature and is unchanged.

Nothing here is built yet.

## The goal
1. Nobody can check in unless they are physically inside the venue.
2. Nobody can check in for someone else, even if the other person shares their login.

## What happens today
`pkg/attendance/usecase/attendance_usecase.go` `CheckIn` / `CheckOut` already record the GPS position, the distance from the venue pin, an "outside venue" flag and a "mock location" flag. But it only records them: an outside or fake-GPS check-in is still accepted. And the only proof of who checks in is the login, which can be shared.

## Part A. Only inside the venue (server rule)
- Check-in is refused when the phone's position is outside the operation's venue circle. Message: "You are 340 m from the venue. Go to the venue and try again."
- Tolerance: the circle radius plus the phone's reported GPS accuracy, with the accuracy part capped at 50 m.
- A position with accuracy worse than 100 m is refused with "Your GPS signal is weak, step outside and try again" (never silently accepted).
- A position flagged as mock/fake location is refused.
- Check-out follows the same rule (leaving from the venue), so nobody can check out remotely.
- Operations without a venue pin: check-in still allowed, but the Admin sees a warning "No venue pin set, check-ins cannot be location-checked" on the operation and in Analytics.
- Exempt: Admin and Monitoring & Evaluation (they oversee, they do not stand a post). Gideon must be on site like everyone else.
- No override button. If someone genuinely cannot check in (broken GPS), their team lead or the Admin uses the existing manual route and it is marked "manual" in the record.
- Old app versions that do not send accuracy: the distance rule still applies; only the accuracy tolerance is skipped.

## Part B. Nobody can check in for someone else
Sharing a login defeats a location rule alone (the helper stands at the venue with the other person's login). So we tie the check-in to the person's own phone and body:

1. **Registered phone**: each person's account is bound to one phone (a random device ID kept in the phone's secure storage) the first time they sign in after this update. Check-in from any other phone is refused: "This is not your registered phone."
   - Admin has a "Reset phone" action on the person (for a lost or replaced phone); it is logged in the audit trail.
   - Signing in on a new phone raises an alert to the person's team lead and the Admin.
2. **Fingerprint / face / phone PIN before every check-in and check-out** (the phone's own unlock, via expo-local-authentication). A shared login does not share a fingerprint. If the phone has no lock set, the app asks them to set one (Admin sees these people in a list).
3. The server records which device and whether the unlock passed, with each check-in.

Honest limit: a person can still physically hand over their own unlocked phone and unlock it for a friend. The fingerprint step makes that a deliberate act that is visible in the record. If it happens in practice, a selfie at check-in is the next step (not in this plan).

## Part C. Seeing it work (Analytics)
- Every refused attempt is logged (who, when, how far, reason).
- Daily Analytics gets a "Check-in attempts refused" card and a list (name, reason, distance), plus an insight line when one person is refused repeatedly.

## Build order
1. Server: refusal rules + attempt log + device registration + reset-phone (Go, with tests).
2. Phone: send accuracy and device ID, fingerprint step, clear refusal messages, "not your phone" screen.
3. Web: Admin "Reset phone", refused-attempts card in Daily Analytics.
4. Local test with throwaway accounts and an emulator at fake locations (inside / outside / weak signal / mock).
5. Ship the server first, then APK 1.0.7. Order matters: the server must accept old phones during the rollout so nobody is locked out.

## Rollout safety
- Server setting "enforce" per operation, default ON for new operations; existing running operations switch on when the Admin turns it on, so a live operation is never surprised mid-shift.
- First check-in after update on a phone auto-registers it (no mass re-setup).

## Decisions I need from you
1. Refuse outright when outside (recommended), or only warn the team lead?
2. Admin and M&E exempt (recommended)?
3. Operations with no pin: allow with warning (recommended) or refuse?
4. Fingerprint required for everyone (recommended), or only when the phone supports it and otherwise fall back to the PIN?

> **One-device rule restored 2026-10-16 without fingerprint.** The owner asked for check-in to be configured to one device again. Check-in now needs (1) the person inside the venue circle (Part A, plus the fake-location and weak-GPS refusals) and (2) the ONE device registered to that person (the first accepted check-in registers it; the phone app and the website share the single slot). There is still NO fingerprint, NO PIN and NO WebAuthn prompt: `unlock_method` is never read and `REQUIRE_SECURE_CHECKIN` is ignored. The Admin "Reset phone" (Users page, Check-ins turned away list, Assistant) is back; the reset routes answer normally again. A check-in with no `device_id` at all (a client that never sends one) is not blocked by the device rule. Location is checked first, so a far-away first attempt does not register the phone.
