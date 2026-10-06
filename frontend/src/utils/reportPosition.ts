import * as Location from 'expo-location';

// Where the phone is, for a report that only has a typed address. Quick and best
// effort: the last position the phone already knows (instant), else one reading with
// a short wait. Returns nothing when location is off or slow - the report is still
// filed, just without a map position (screens then say so instead of drawing a pin).
export async function getReportPosition(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 });
    if (last?.coords) return { latitude: last.coords.latitude, longitude: last.coords.longitude };
    const current = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
    ]);
    return current?.coords ? { latitude: current.coords.latitude, longitude: current.coords.longitude } : null;
  } catch {
    return null;
  }
}