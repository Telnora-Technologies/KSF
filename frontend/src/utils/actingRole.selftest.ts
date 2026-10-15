// Plain checks for actingRole.ts. Run with:  npx tsx src/utils/actingRole.selftest.ts
import { toServerRoleName, ACTING_ROLE_HEADER, noticeRoleChanged, setRoleChangedHandler, ROLE_CHANGED_MESSAGE } from './actingRole'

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

// the 'role changed' refusal starts one roles check, and never loops
let calls = 0
eq(noticeRoleChanged(403, ROLE_CHANGED_MESSAGE, 1000), false, 'nothing registered yet')
setRoleChangedHandler(() => { calls++ })
eq(noticeRoleChanged(500, ROLE_CHANGED_MESSAGE, 100000), false, 'only a 403')
eq(noticeRoleChanged(403, 'Something else', 100000), false, 'only the exact words')
eq(noticeRoleChanged(403, ROLE_CHANGED_MESSAGE, 100000), true, 'first refusal starts the check')
eq(noticeRoleChanged(403, ROLE_CHANGED_MESSAGE, 110000), false, 'second refusal soon after is ignored')
eq(noticeRoleChanged(403, ROLE_CHANGED_MESSAGE, 131000), true, 'after the gap it may run again')
eq(calls, 2, 'handler ran twice')
console.log('actingRole selftest ok')
