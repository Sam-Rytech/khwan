// Staff mirror checks (text, buttons, actions through the order engine). Run: npx tsx scripts/check-staff.ts
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dbPath = join(tmpdir(), `khwan-staff-${Date.now()}.db`);
process.env.DB_PATH = dbPath;
const { Orders } = await import('../server/src/orders.js');
const { staffText, staffButtons, runStaffAction, staffChatFor } = await import('../server/src/telegram/staff.js');
const { settings } = await import('../server/src/db.js');

let fail = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail.replace(/\n/g, ' | ') : ''}`);
};
const actions = (o: any) => staffButtons(o).flat().map((b) => b.action).join(',');

const orders = new Orders();
const o = orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: { chatId: 1 }, customerName: 'Aziz',
  cart: [{ sku: 'plov', qty: 2 }, { sku: 'tea', qty: 1 }], payMode: 'pickup_cash' });

const t = staffText(o);
check('text: code, status, branch', t.startsWith('#1 · 🆕 NEW · Oshxona'), t);
check('text: items + unpaid amount', t.includes('2× Plov, 1× Green tea') && t.includes('UNPAID · collect 98,000 UZS'));
check('new + unpaid buttons', actions(o) === 'paid,ready,delay,oos,cancel', actions(o));

check('Ready button → READY', runStaffAction(orders, o.id, 'ready').ok && orders.get(o.id)!.status === 'ready');
check('ready + unpaid buttons', actions(orders.get(o.id)) === 'paid,collected,cancel', actions(orders.get(o.id)));
check('Collected refused while unpaid', !runStaffAction(orders, o.id, 'collected').ok);
check('Paid cash', runStaffAction(orders, o.id, 'paid').ok && staffText(orders.get(o.id)!).includes('💰 PAID (cash)'));
check('ready + paid buttons', actions(orders.get(o.id)) === 'collected,cancel');
check('Collected → no buttons', runStaffAction(orders, o.id, 'collected').ok && staffButtons(orders.get(o.id)!).length === 0);
check('double press is harmless', !runStaffAction(orders, o.id, 'ready').ok);

const p = orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: {}, customerName: 'B', cart: [{ sku: 'samsa', qty: 1 }], payMode: 'pickup_cash' });
check('Out of stock → PROBLEM with note', runStaffAction(orders, p.id, 'oos').ok && staffText(orders.get(p.id)!).includes('⚠️ PROBLEM') && staffText(orders.get(p.id)!).includes('Note:'));
check('Cancel → CANCELLED', runStaffAction(orders, p.id, 'cancel').ok && staffText(orders.get(p.id)!).includes('❌ CANCELLED'));

check('no staff group by default', staffChatFor('lagos') === null);
settings.set('staff_chat:lagos', '-100123');
check('/staffhere setting is per branch', staffChatFor('lagos') === -100123);

(await import('../server/src/db.js')).db.close();
for (const s of ['', '-wal', '-shm']) rmSync(dbPath + s, { force: true });
process.exit(fail ? 1 : 0);
