// Plain checks for autoSelectRole.ts. Run with:  npx tsx src/utils/autoSelectRole.selftest.ts
import { autoSelectableRole, mayAutoSelect } from './autoSelectRole'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

eq(autoSelectableRole(['admin']), 'admin', 'one role goes straight in')
eq(autoSelectableRole(['finance']), 'finance', 'one role (finance)')
eq(autoSelectableRole(['admin', 'gideon']), null, 'two roles choose')
eq(autoSelectableRole(['m_and_e', 'quick_response', 'team_lead']), null, 'three roles choose')
eq(autoSelectableRole([]), null, 'no roles: the selector explains')
eq(autoSelectableRole(null), null, 'null')
eq(autoSelectableRole(undefined), null, 'undefined')
eq(autoSelectableRole(['admin', 'admin']), 'admin', 'the same role twice is still one choice')
// a role the app cannot show does not count as a choice
const known = (r: string) => r !== 'mystery'
eq(autoSelectableRole(['admin', 'mystery'], known), 'admin', 'one showable role plus an unknown one')
eq(autoSelectableRole(['mystery'], known), null, 'only an unknown role: nothing to select')
eq(autoSelectableRole(['admin', 'gideon', 'mystery'], known), null, 'two showable roles still choose')

// when the selector may select by itself
eq(mayAutoSelect({ isAuthenticated: true, mustChangePassword: false, selectedRole: null }), true, 'signed in, nothing chosen')
eq(mayAutoSelect({ isAuthenticated: true, mustChangePassword: true, selectedRole: null }), false, 'password change first')
eq(mayAutoSelect({ isAuthenticated: false, selectedRole: null }), false, 'signed out')
eq(mayAutoSelect({ isAuthenticated: true, selectedRole: 'admin' }), false, 'already chosen')
console.log('autoSelectRole selftest ok')
