# Copilot instructions (ksf-fe)

## Build, lint, typecheck

- Install deps: `npm ci` (or `npm install`)
- Start dev server (Expo): `npm run dev`
- Run on device/simulator:
  - Android: `npm run android`
  - iOS: `npm run ios`
- Build web export: `npm run build:web`
- Lint (Expo/ESLint): `npm run lint`
- Typecheck (strict): `npx tsc --noEmit`
- Autofix lint where possible: `npx eslint . --fix`

## Testing

- No test runner is configured (no `npm test` script, no Jest config, and no `*.test.*` files).

## High-level architecture (big picture)

### Routing & navigation (Expo Router)

- File-based routing lives under `/app`.
- Root providers are wired in `app/_layout.tsx`:
  - Redux `<Provider>` + `redux-persist` `<PersistGate>` (see `src/state/store.ts`)
  - Theme provider (`src/theme/ThemeContext.tsx`) and a separate system-scheme theme hook (`src/theme/useAppTheme.ts`)
  - Notification context (`src/contexts/NotificationContext`)
- Auth stack is defined in `app/(auth)/_layout.tsx` (`login`, `roleSelector`, plus PIN routes referenced by code).
- Main app shell is `app/(app)/_layout.tsx`:
  - Uses `Tabs`, but hides the tab bar (`tabBarStyle.display = 'none'`) and renders a custom slide-in drawer.
  - Global overlay UI like `FloatingAIChat` is mounted here.

### Auth + role selection + RBAC

- Auth state is in `src/state/features/authSlice.ts` (`token`, `user`, `selectedRole`).
- After login, users must pick a `selectedRole`; the app layout redirects to `/(auth)/roleSelector` when missing.
- Role-based access is enforced in two places:
  - UI: `roleTabConfigs` in `app/(app)/_layout.tsx` controls which screens appear in the drawer for each role.
  - Guardrail: `canAccessScreen()` in `src/utils/rolePermissions.ts` redirects unauthorized navigation attempts back to `/(app)/dashboard`.
  - Note: the route guard uses some screen-name aliases (e.g. `transportRoutes` → `transportRoutesManagement`).

### Data layer (Axios + RTK Query)

- Axios client lives in `src/api/index.ts` (`apiClient`), with request/response interceptors.
  - Token is stored in AsyncStorage under key `authToken` and injected by the request interceptor.
  - Helper fns exist: `setAuthToken()`, `clearAuthToken()`, `getStoredAuthToken()`.
- RTK Query API lives in `src/state/features/apiSlice.ts` (large file):
  - Uses a custom `axiosBaseQuery` that dynamically imports `apiClient` to avoid circular imports.
  - `baseQueryWithReauth` logs the user out on `401` by dispatching `logout()` (no refresh flow here).
  - Many request/response types are defined inside `apiSlice.ts` (not only in `src/types/index.ts`).

### Background behaviors / security flows

- Lockdown:
  - Login checks `/system/lockdown` before dispatching `loginSuccess`.
  - App shell polls lockdown (`useGetLockdownStatusQuery`) every 10s when a token exists; non-elevated roles get `LockdownBlockScreen`.
- Location tracking:
  - `app/(app)/_layout.tsx` requests foreground location permission and periodically calls `updateUserLocation` (with reverse-geocoded address) when the user moved > 50m.
- Session protection:
  - Separate from PIN lock, `app/(app)/_layout.tsx` auto-logs out if the app was backgrounded for > 5 minutes (AsyncStorage key `app_background_time`).
  - PIN lock uses `expo-secure-store` (`pin_enabled`, `user_pin`) via `hooks/usePinLock.ts` and routes to `/(auth)/pin-entry`.

### Theming

- Theme tokens live in `src/theme/theme.ts` (dark/light palettes).
- `ThemeContext` (`src/theme/ThemeContext.tsx`) persists the user preference in AsyncStorage (`@ksf_theme_mode`).
- Most screens/components use `useAppTheme()` (system color scheme) for colors; follow existing usage in the file you’re editing.

## Key conventions to follow

- Prefer adding new screens under `src/features/<feature>/screens/` and shared UI under `src/features/shared/` (matches current structure).
- Screen names in navigation/RBAC are string keys (e.g. `dashboard`, `teamCommunication`, `blacklist/index`); when adding a screen, update both:
  - `roleTabConfigs` in `app/(app)/_layout.tsx` (if it should show in the drawer)
  - `rolePermissions.allowedScreens` in `src/utils/rolePermissions.ts` (if it should be accessible)
- Imports are typically grouped (from `AGENTS.md`): React/React Native → Expo → third-party → local.
- Path aliasing is enabled: `@/*` maps to repo root (see `tsconfig.json`).
