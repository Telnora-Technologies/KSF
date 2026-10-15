// A quick "are you too far from the venue?" check, done on the phone BEFORE it sends the check-in, so a person
// who is far away is told at once. It uses the same rule as the server (the venue circle plus the phone's own GPS
// accuracy, at most 50 m). The server stays the authority: it repeats the check and keeps the record of the attempt.

export type VenueCircle = { venue_latitude?: number | null; venue_longitude?: number | null; venue_radius_m?: number | null }

const MAX_ACCURACY_ALLOWANCE_M = 50
const DEFAULT_RADIUS_M = 150

const toRad = (d: number) => (d * Math.PI) / 180

// Great-circle distance in metres (same formula and earth radius as the server).
export const metersBetween = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1000
}

// null when the operation has no venue point (nothing to measure against: skip the early check).
export const tooFarFromVenue = (
  venue: VenueCircle | undefined,
  pos: { latitude: number; longitude: number; accuracy_m?: number },
): { meters: number; radius: number } | null => {
  if (!venue || venue.venue_latitude == null || venue.venue_longitude == null) return null
  const radius = venue.venue_radius_m ?? DEFAULT_RADIUS_M
  const allowance = pos.accuracy_m && pos.accuracy_m > 0 ? Math.min(pos.accuracy_m, MAX_ACCURACY_ALLOWANCE_M) : 0
  const meters = metersBetween(venue.venue_latitude, venue.venue_longitude, pos.latitude, pos.longitude)
  return meters > radius + allowance ? { meters, radius } : null
}

// The same sentence the server gives.
export const tooFarMessage = (meters: number, radius: number, kind: 'in' | 'out'): string => {
  const rounded = Math.floor(meters + 0.5)
  const far = rounded >= 1000 ? `${(rounded / 1000).toFixed(1)} km` : `${rounded} m`
  return `You are ${far} from the venue. You must be within ${Math.floor(radius)} m of it to check ${kind}. Go to the venue and try again.`
}

// What to show when the server turns a check-in or check-out away: ITS words, whatever the reason (already checked
// in, fake location, weak GPS, no venue set, outside the venue). The app's own sentence is only for a reply that
// carries no message.
export const refusalMessage = (serverSaid: unknown, ownSentence: string): string =>
  typeof serverSaid === 'string' && serverSaid.trim() ? serverSaid.trim() : ownSentence

// Gives a slow job a limit: resolves with the job's answer, or rejects with the error from onTimeout() after ms.
export const withTimeout = <T>(job: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(onTimeout()), ms)
    job.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
