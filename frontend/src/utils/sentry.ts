import { cleanText, MAX_MESSAGE_LENGTH } from './crashNote';

// Sentry's native piece is not in the currently-installed app (the same
// situation push notifications hit - see PushNotificationsProvider.tsx):
// every call here must be safe to run on a build that doesn't have it
// compiled in at all, so nothing here may ever throw past its own try/catch.

let triedInit = false;
let initialized = false;

function loadSentry(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@sentry/react-native');
  } catch {
    return null;
  }
}

function scrubMessage(message: unknown): string | undefined {
  return typeof message === 'string' ? cleanText(message, MAX_MESSAGE_LENGTH) : undefined;
}

// Blanks out anything that looks like an email or phone number from whatever
// free text would otherwise leave the phone - the same rule the local crash
// note (crashNote.ts) already applies. An error message can contain what was
// on screen (a name, an email, a phone number); none of that should reach an
// outside company.
function scrubEvent(event: any): any {
  if (event?.message) event.message = scrubMessage(event.message) ?? event.message;
  if (Array.isArray(event?.exception?.values)) {
    event.exception.values = event.exception.values.map((v: any) => ({
      ...v,
      value: scrubMessage(v?.value) ?? v?.value,
    }));
  }
  return event;
}

function scrubBreadcrumb(breadcrumb: any): any {
  if (breadcrumb?.message) breadcrumb.message = scrubMessage(breadcrumb.message) ?? breadcrumb.message;
  return breadcrumb;
}

// Only turns on when a DSN is actually configured (EXPO_PUBLIC_SENTRY_DSN) -
// a build with none set behaves exactly as it did before this existed.
export function initSentryIfConfigured(): void {
  if (triedInit) return;
  triedInit = true;
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  const Sentry = loadSentry();
  if (!Sentry) return;
  try {
    Sentry.init({
      dsn,
      sendDefaultPii: false,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
    });
    initialized = true;
  } catch {
    // Crash reporting must never cause a crash of its own.
  }
}

// Called from the same two places saveCrashNote already is (crashRecorder.ts)
// - Sentry gets exactly the crashes the local note already captures, nothing
// wider.
export function reportCrash(error: unknown, isFatal: boolean): void {
  if (!triedInit) initSentryIfConfigured();
  if (!initialized) return;
  const Sentry = loadSentry();
  if (!Sentry) return;
  try {
    Sentry.captureException(error, { tags: { fatal: isFatal ? 'true' : 'false' } });
  } catch {
    // Crash reporting must never cause a crash of its own.
  }
}
