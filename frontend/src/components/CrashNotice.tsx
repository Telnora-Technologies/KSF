import { useEffect } from 'react';
import { Alert } from 'react-native';
import { readCrashNote, markCrashNoteSeen } from '../utils/crashRecorder';

// If the app closed because of an error last time, say so once when it opens again, in
// plain words. (The note itself stays on the phone for whoever looks into it.)
export default function CrashNotice() {
  useEffect(() => {
    let cancelled = false;
    readCrashNote().then((note) => {
      if (cancelled || !note?.fatal) return;
      markCrashNoteSeen();
      Alert.alert(
        'The app closed unexpectedly',
        'It closed because of an error the last time you used it. If this keeps happening, tell your administrator.'
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
