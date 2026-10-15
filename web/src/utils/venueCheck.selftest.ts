// Plain checks for venueCheck.ts. Run with:  npx tsx src/utils/venueCheck.selftest.ts
import { tooFarFromVenue, tooFarMessage, refusalMessage, geolocationErrorMessage, withComputerHint } from './venueCheck'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

eq(tooFarFromVenue(undefined, { latitude: 1, longitude: 1 }), null, 'no venue')
eq(tooFarMessage(333.4, 100, 'out'), 'You are 333 m from the venue. You must be within 100 m of it to check out. Go to the venue and try again.', 'message m')

eq(refusalMessage('You have already checked in.', 'own'), 'You have already checked in.', 'server message wins')
eq(refusalMessage('', 'own'), 'own', 'blank message')
eq(refusalMessage(undefined, 'own'), 'own', 'no message')

eq(geolocationErrorMessage(1).startsWith('Location permission is needed'), true, 'code 1')
eq(geolocationErrorMessage(2), 'Your position is not available right now. Check that location is on for this site.', 'code 2')
eq(geolocationErrorMessage(3), 'Finding your position took too long. Try again, or use your phone.', 'code 3')
eq(geolocationErrorMessage(undefined).startsWith('Location permission is needed'), true, 'unknown code')

const weak = "Your phone's GPS signal is too weak to confirm where you are. Move to open sky and try again."
eq(withComputerHint(weak), `${weak} Computers are often not accurate enough. Please check in with your phone.`, 'weak signal hint')
eq(withComputerHint(withComputerHint(weak)), withComputerHint(weak), 'hint added once')
eq(withComputerHint('You have already checked in.'), 'You have already checked in.', 'other messages untouched')
console.log('venueCheck selftest ok')
