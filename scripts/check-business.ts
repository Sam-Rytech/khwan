// R3 checks: DM → order / CHECK DM / ignore, receipt text, DM orders in the queue.
// Run: npx tsx scripts/check-business.ts
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dbPath = join(tmpdir(), `khwan-biz-${Date.now()}.db`);
process.env.DB_PATH = dbPath;
const { planDm, dmReceiptText } = await import('../server/src/telegram/business.js');
const { Orders, toTicket } = await import('../server/src/orders.js');
const { staffText } = await import('../server/src/telegram/staff.js');

let fail = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail.replace(/\n/g, ' | ') : ''}`);
};

const order = planDm('2 plov and a green tea pls', 'tashkent');
check('clear order → order', order.kind === 'order' && JSON.stringify(order.cart) === '[{"sku":"plov","qty":2},{"sku":"tea","qty":1}]');
const unsure = planDm('2 plov and a pizza', 'tashkent');
check('unclear → CHECK DM with the quote', unsure.kind === 'check' && unsure.note === 'CHECK DM: "2 plov and a pizza"');
check('question → ignored (owner answers)', planDm('what time do you close?', 'tashkent').kind === 'ignore');
check('greeting / empty → ignored', planDm('Assalomu alaykum!', 'tashkent').kind === 'ignore' && planDm('', 'tashkent').kind === 'ignore');
const long = planDm('3 samsa and also that new dish you posted on instagram yesterday evening with the herbs', 'tashkent');
check('long CHECK note is trimmed', long.kind === 'check' && long.note.length <= 72 && long.note.endsWith('…"'), long.kind === 'check' ? long.note : '');

const orders = new Orders();
const o = orders.create({ branchId: 'tashkent', channel: 'tg_business', customerRef: { bcId: 'bc1', chatId: 42 }, customerName: 'Dilnoza', cart: order.kind === 'order' ? order.cart : [], payMode: 'pickup_cash' });
const r = dmReceiptText(o, order);
check('receipt: code, items, total, pickup', r.startsWith(`Got it ✓ Order ${o.code}: 2× Plov, 1× Green tea · 98,000 UZS, pay at pickup.`), r);
check('DM order on the glasses as TG DM', toTicket(o).channel === 'tg_business' && toTicket(o).customerName === 'Dilnoza');
check('staff group shows Telegram DM', staffText(o).includes('Telegram DM · Dilnoza'));

const c = orders.create({ branchId: 'tashkent', channel: 'tg_business', customerRef: { bcId: 'bc1', chatId: 43 }, customerName: 'Aziz', cart: unsure.kind === 'check' ? unsure.cart : [], payMode: 'pickup_cash', note: unsure.kind === 'check' ? unsure.note : undefined });
check('CHECK DM ticket keeps parsed items + note', c.items[0]?.sku === 'plov' && c.note.startsWith('CHECK DM') && toTicket(c).note.startsWith('CHECK DM'));
check('CHECK receipt promises a human', dmReceiptText(c, unsure).includes('A staff member will confirm'));
const typed = orders.create({ branchId: 'tashkent', channel: 'tg_chat', customerRef: { chatId: 44 }, customerName: 'Sam', cart: [{ sku: 'samsa', qty: 2 }], payMode: 'pickup_cash' });
check('typed-to-bot order (no Premium): TG CHAT / Telegram chat', toTicket(typed).channel === 'tg_chat' && staffText(typed).includes('Telegram chat · Sam'));
check('DM orders join the same queue, oldest first (+typed)', orders.queue('tashkent').map((x) => x.id).join(',') === `${o.id},${c.id},${typed.id}`);

(await import('../server/src/db.js')).db.close();
for (const s of ['', '-wal', '-shm']) rmSync(dbPath + s, { force: true });
process.exit(fail ? 1 : 0);
