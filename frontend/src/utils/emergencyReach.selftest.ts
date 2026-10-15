// Plain checks for emergencyReach() in reportFlow.ts. Run with:  npx tsx src/utils/emergencyReach.selftest.ts
import { emergencyReach } from './reportFlow'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

eq(emergencyReach('admin'), 'everyone', 'admin')
eq(emergencyReach('gideon'), 'the people on your operation, plus Admin, QRF and M&E', 'gideon still reaches M&E')
eq(emergencyReach('traffic_unit'), "your team, your team lead, your operation's Gideon, plus Admin, QRF and M&E", 'field role still reaches M&E')
for (const r of ['transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor']) {
  eq(emergencyReach(r).includes('M&E'), false, `${r} no longer names M&E`)
  eq(emergencyReach(r), "your team, your team lead, your operation's Gideon, plus Admin and QRF", `${r} sentence`)
}
console.log('emergencyReach selftest ok')
