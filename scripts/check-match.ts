// Rule-based DM matcher checks. Run: npx tsx scripts/check-match.ts
import { BRANCHES } from '../server/src/config/branches.js';
import { matchMenu } from '../server/src/parse/menuMatch.js';

let fail = 0;
const T = BRANCHES.tashkent.menu;
const L = BRANCHES.lagos.menu;
const fmt = (r: ReturnType<typeof matchMenu>) => `${r.items.map((i) => `${i.qty}×${i.sku}`).join(' ')}${r.unknown.length ? ` ?[${r.unknown.join(',')}]` : ''} ${r.confident ? 'OK' : 'CHECK'}`;
const cases: [string, string, typeof T, string][] = [
  // name, message, menu, expected
  ['digits + "and"', '2 plov and a green tea pls', T, '2×plov 1×tea OK'],
  ['number words', 'two plov, three samsas', T, '2×plov 3×samsa OK'],
  ['"x" before and after', '2x plov, samsa x3', T, '2×plov 3×samsa OK'],
  ['× sign', '2× Lagman', T, '2×lagman OK'],
  ['repeated item adds up', 'plov, plov and one more plov', T, '3×plov OK'],
  ['Uzbek', 'Salom! ikkita osh va bitta choy', T, '2×plov 1×tea OK'],
  ['polite filler only', 'Hi, can I get 1 shashlik please?', T, '1×shashlik OK'],
  ['unknown dish → CHECK', '2 plov and a pizza', T, '2×plov ?[pizza] CHECK'],
  ['question, no items', 'what time do you close?', T, ' ?[what,time,do,close] CHECK'],
  ['greeting only', 'hello', T, ' CHECK'],
  ['Lagos: jollof + suya', 'abeg 2 jollof rice and suya', L, '2×jollof 1×suya OK'],
  ['Lagos: puff-puff', 'Puff puff x4 and one chapman', L, '4×puff 1×chapman OK'],
  ['Lagos: plural rice', 'two jollof', L, '2×jollof OK'],
];
for (const [name, msg, menu, want] of cases) {
  const got = fmt(matchMenu(msg, menu));
  const pass = got === want;
  if (!pass) fail++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}: "${msg}" → ${got}${pass ? '' : `   (want ${want})`}`);
}
process.exit(fail ? 1 : 0);
