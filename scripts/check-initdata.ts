// Sanity check for Mini App initData validation. Run: npx tsx scripts/check-initdata.ts
import { signInitData, validateInitData } from '../server/src/telegram/initdata.js';

const tok = '123:ABC';
const good = signInitData({ id: 42, first_name: 'Aziz' }, tok);
const cases: [string, boolean, ReturnType<typeof validateInitData>][] = [
  ['valid', true, validateInitData(good, tok)],
  ['wrong bot token', false, validateInitData(good, '123:XYZ')],
  ['tampered user', false, validateInitData(good.replace('Aziz', 'Evil'), tok)],
  ['expired', false, validateInitData(signInitData({ id: 1, first_name: 'x' }, tok, 1000), tok)],
  ['empty', false, validateInitData('', tok)],
];
let fail = 0;
for (const [name, want, got] of cases) {
  const pass = got.ok === want;
  if (!pass) fail++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  → ${JSON.stringify(got)}`);
}
process.exit(fail ? 1 : 0);
