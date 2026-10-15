// Plain checks for venueCheck.ts. Run with:  npx tsx src/utils/venueCheck.selftest.ts
import { metersBetween, tooFarFromVenue, tooFarMessage } from './venueCheck'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }
const venue = { venue_latitude: 6.5, venue_longitude: 3.3, venue_radius_m: 100 }

// 0.001 degree of latitude is about 111 m
const m = metersBetween(6.5, 3.3, 6.501, 3.3)
if (m < 110 || m > 112) throw new Error(`distance off: ${m}`)
eq(metersBetween(6.5, 3.3, 6.5, 3.3), 0, 'same point')

eq(tooFarFromVenue(undefined, { latitude: 1, longitude: 1 }), null, 'no venue')
eq(tooFarFromVenue({ venue_radius_m: 100 }, { latitude: 1, longitude: 1 }), null, 'no venue point')
eq(tooFarFromVenue(venue, { latitude: 6.5002, longitude: 3.3 }), null, '22 m is inside')
eq(tooFarFromVenue(venue, { latitude: 6.503, longitude: 3.3 })?.radius, 100, '333 m is outside')
// the phone's own accuracy is allowed, up to 50 m: 130 m away with 40 m accuracy is fine, with 10 m is not
eq(tooFarFromVenue(venue, { latitude: 6.50117, longitude: 3.3, accuracy_m: 40 }), null, 'accuracy allowance')
eq(tooFarFromVenue(venue, { latitude: 6.50117, longitude: 3.3, accuracy_m: 10 }) !== null, true, 'small accuracy, still outside')
eq(tooFarFromVenue(venue, { latitude: 6.5015, longitude: 3.3, accuracy_m: 90 }) !== null, true, 'allowance is capped at 50 m')
// no radius given: the default circle of 150 m
eq(tooFarFromVenue({ venue_latitude: 6.5, venue_longitude: 3.3 }, { latitude: 6.5012, longitude: 3.3 }), null, 'default radius')

eq(tooFarMessage(257800, 300, 'in'), 'You are 257.8 km from the venue. You must be within 300 m of it to check in. Go to the venue and try again.', 'message km')
eq(tooFarMessage(333.4, 100, 'out'), 'You are 333 m from the venue. You must be within 100 m of it to check out. Go to the venue and try again.', 'message m')
console.log('venueCheck selftest ok')
