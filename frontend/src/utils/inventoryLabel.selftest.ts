// Plain checks for inventoryLabel.ts. Run with:  npx tsx src/utils/inventoryLabel.selftest.ts
import { itemParts, itemSentence } from './inventoryLabel'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

eq(itemParts('Radio', 'Radio 3'), { main: 'Radio 3' }, 'unrenamed numbered item shows its code alone')
eq(itemParts('radio', 'Radio'), { main: 'Radio' }, 'same name and code, any capitals')
eq(itemParts(undefined, 'Radio 3'), { main: 'Radio 3' }, 'no name')
eq(itemParts('  ', 'Radio 3'), { main: 'Radio 3' }, 'blank name')
eq(itemParts('Radio 1', 'Radio 14'), { main: 'Radio 1', sub: 'code Radio 14' }, 'rename that the code merely starts with keeps the code')
eq(itemParts('walkie 3', 'Radio 3'), { main: 'walkie 3', sub: 'code Radio 3' }, 'plain rename')
eq(itemParts('Rad', 'Radio 3'), { main: 'Rad', sub: 'code Radio 3' }, 'partial word is a rename')
eq(itemSentence('Radio 1', 'Radio 14'), 'Radio 1 (code Radio 14)', 'sentence for a rename')
eq(itemSentence('Radio', 'Radio 3'), 'Radio 3', 'sentence for an unrenamed item')
eq(itemParts('Radio', 'Radio 3', true), { main: 'Radio', sub: 'code Radio 3' }, 'renamed to exactly the type word still shows the code')
eq(itemParts('radio', 'Radio 3', true), { main: 'radio', sub: 'code Radio 3' }, 'renamed, other capitals')
eq(itemParts('Radio', 'Radio 3', false), { main: 'Radio 3' }, 'not renamed keeps the old rule')
eq(itemParts('vest', 'Vest', true), { main: 'Vest' }, 'renamed but same as the code: code alone')
eq(itemSentence('Radio', 'Radio 3', true), 'Radio (code Radio 3)', 'sentence for a renamed item')
console.log('inventoryLabel selftest ok')
