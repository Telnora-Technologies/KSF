import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildCrashNote, parseCrashNote, CrashNote } from './crashNote';
import { reportCrash } from './sentry';

// Keeps the newest error note on the phone (see crashNote.ts). Only the newest is kept.
const KEY = 'last_crash_note';

export async function saveCrashNote(error: unknown, fatal: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(buildCrashNote(error, fatal)));
  } catch {
    // Recording must never cause a second error.
  }
  // Both callers of saveCrashNote get this too (P3b) - one choke point so a
  // future new caller can't forget to wire it in separately.
  reportCrash(error, fatal);
}

export async function readCrashNote(): Promise<CrashNote | null> {
  try {
    return parseCrashNote(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
}

// After the person has been told about an unexpected close, keep the note (for whoever
// investigates) but stop treating it as news.
export async function markCrashNoteSeen(): Promise<void> {
  try {
    const note = await readCrashNote();
    if (note) await AsyncStorage.setItem(KEY, JSON.stringify({ ...note, fatal: false }));
  } catch {
    // ignore
  }
}

let installed = false;

// Notes every error the app does not catch (including ones that close the app), then
// lets the normal handling carry on. Safe to call more than once.
export function installCrashRecorder(): void {
  if (installed) return;
  const errorUtils = (globalThis as any).ErrorUtils;
  if (!errorUtils?.setGlobalHandler || !errorUtils?.getGlobalHandler) return;
  installed = true;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    saveCrashNote(error, isFatal === true);
    if (previous) previous(error, isFatal);
  });
}
