// Plain checks for actingRole.ts. Run with:  npx tsx src/utils/actingRole.selftest.ts
import { noticeRoleChanged, setRoleChangedHandler, ROLE_CHANGED_MESSAGE, actingRoleHeaders, setActingRole, getActingRole, toServerRoleName, ACTING_ROLE_HEADER } from './actingRole'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

eq(toServerRoleName('Quick Response'), 'quick_response', 'spaces and capitals')
eq(toServerRoleName('team_lead'), undefined, 'team lead is roster-derived')

// no saved sign-in here (no browser): starts with no hat
eq(actingRoleHeaders(), {}, 'no hat at the start')
setActingRole('finance')
eq(actingRoleHeaders(), { [ACTING_ROLE_HEADER]: 'finance' }, 'hat set')
setActingRole('monitoring_evaluation')
eq(getActingRole(), 'monitoring_evaluation', 'hat switched')
eq(actingRoleHeaders(), { [ACTING_ROLE_HEADER]: 'monitoring_evaluation' }, 'new hat is used at once')
setActingRole(undefined)
eq(actingRoleHeaders(), {}, 'cleared on sign-out')
setActingRole('bad;role')
eq(actingRoleHeaders(), {}, 'odd value sends nothing')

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
