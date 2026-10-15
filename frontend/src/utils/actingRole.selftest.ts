// Plain checks for actingRole.ts. Run with:  npx tsx src/utils/actingRole.selftest.ts
import { toServerRoleName, ACTING_ROLE_HEADER } from './actingRole'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

for (const r of ['admin', 'gideon', 'finance', 'secretariat', 'inventory', 'monitoring_evaluation', 'transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor', 'quick_response', 'access_control', 'surveillance', 'crowd_control', 'traffic_unit']) {
  eq(toServerRoleName(r), r, `server name stays ${r}`)
}
eq(toServerRoleName('m_and_e'), 'monitoring_evaluation', 'm_and_e')
eq(toServerRoleName('M & E'.replace(/\s*&\s*/g, '_and_')), 'monitoring_evaluation', 'M and E text')
eq(toServerRoleName('Quick Response'), 'quick_response', 'spaces and capitals')
eq(toServerRoleName('team_lead'), undefined, 'team lead is roster-derived')
eq(toServerRoleName(null), undefined, 'null')
eq(toServerRoleName(undefined), undefined, 'undefined')
eq(toServerRoleName(''), undefined, 'empty')
eq(toServerRoleName('bad;role'), undefined, 'odd characters')
eq(ACTING_ROLE_HEADER, 'X-Acting-Role', 'header name')
console.log('actingRole selftest ok')
