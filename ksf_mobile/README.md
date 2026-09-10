# KSF Mobile (Koinonia Security Hub)

Flutter (Android + iOS) client for the `ksf` Go backend, built feature-first
alongside `frontend/` (React Native) and `web/` (React) as a sibling app.

## Running locally

1. Bring up the backend (MySQL + Redis + app) from the repo root:
   ```
   docker compose up
   ```
2. Run the app pointing at that backend:
   ```
   # Web / Windows / macOS desktop / iOS simulator — localhost works and is the default
   flutter run

   # Android emulator ONLY — 10.0.2.2 is the emulator's special host-loopback
   # address; localhost does NOT work here and must be overridden explicitly:
   flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8080/api/v1
   ```
   If `API_BASE_URL` is omitted, it defaults to `http://localhost:8080/api/v1`.

## Architecture

- **Feature-first**: `lib/features/{module}` mirrors the backend's `pkg/{module}` layout conceptually (data/domain/presentation), one folder per backend module.
- **State management**: Riverpod (`flutter_riverpod`).
- **Networking**: a single shared `Dio` client (`lib/core/api/api_client.dart`) with an `AuthInterceptor` that attaches the JWT and clears it on 401 — the backend has no refresh-token endpoint, so 401 always means "log in again."
- **Response shape**: every endpoint wraps its payload in `{success, data, message, token, error, metadata}` — always check `success`, not just the HTTP status (`lib/core/models/envelope.dart`).
- **Navigation**: `go_router`, with redirects driven by `authStateProvider` (`lib/core/router/app_router.dart`): unauthenticated → `/login`, authenticated + multiple roles + none selected → `/role-select`, otherwise → `/dashboard`.
- **Roles**: fetched at runtime from `GET /auth/roles` rather than hardcoded, to avoid guessing at role-name strings.

## Build status

- [x] Foundation (API client, auth, router, theme)
- [x] Auth + navigation shell (login, role selection, per-role dashboard placeholder for all 13 roles)
- [ ] Super Admin + Gideon screens
- [ ] Shift check-in/out UI
- [ ] Per-unit-role screens
- [ ] Notifications inbox
- [ ] Chat
- [ ] Transport module
- [ ] Remaining modules + polish

See the implementation plan for the full phased build order and architectural rationale.
