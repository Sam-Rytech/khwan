// Order state machine check on a throwaway DB. Run: npx tsx scripts/check-orders.ts
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dbPath = join(tmpdir(), `khwan-check-${Date.now()}.db`);
process.env.DB_PATH = dbPath;
const { Orders } = await import('../server/src/orders.js');
const { TICKET_MENU } = await import('../shared/protocol.js');

const orders = new Orders();
const events: string[] = [];
orders.on('change', (o, ev) => events.push(`${o.code}:${ev}`));
let fail = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};

const a = orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: { chatId: 1 }, customerName: 'Aziz',
  cart: [{ sku: 'plov', qty: 2 }, { sku: 'samsa', qty: 1 }, { sku: 'plov', qty: 1 }], payMode: 'pickup_cash' });
check('create merges lines + totals', a.items.length === 2 && a.items[0].qty === 3 && a.totalFiat === 3 * 45000 + 12000, `${a.code} ${a.totalFiat}`);
check('codes count up per branch', orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: {}, customerName: 'B', cart: [{ sku: 'tea', qty: 1 }], payMode: 'pickup_cash' }).code === '#2');
check('lagos has its own counter + NGN', (() => { const l = orders.create({ branchId: 'lagos', channel: 'whatsapp', customerRef: { phone: '+234' }, customerName: 'Ada', cart: [{ sku: 'jollof', qty: 1 }], payMode: 'pickup_cash' }); return l.code === '#1' && l.currency === 'NGN'; })());
let threw = false; try { orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: {}, customerName: 'x', cart: [{ sku: 'pizza', qty: 1 }], payMode: 'pickup_cash' }); } catch { threw = true; }
check('rejects unknown sku', threw);
{
  // Yesterday's still-open #1..#3 must not be reused today.
  const { db } = await import('../server/src/db.js');
  const yday = Date.now() - 86_400_000 - 60_000;
  db.prepare(`INSERT INTO orders (branch_id, num, channel, customer_ref, customer_name, items, total_fiat, currency, pay_mode, pay_status, status, created_at)
              VALUES ('lagos', 3, 'whatsapp', '{}', 'Old', '[]', 0, 'NGN', 'pickup_cash', 'unpaid', 'ready', ?)`).run(yday);
  const n = orders.create({ branchId: 'lagos', channel: 'whatsapp', customerRef: {}, customerName: 'New', cart: [{ sku: 'suya', qty: 1 }], payMode: 'pickup_cash' });
  check('never reuses a number still open from yesterday', n.code === '#4', n.code);
}
check('queue is oldest first', orders.queue('tashkent').map((o) => o.code).join(',') === '#1,#2');

check('advance new→ready', orders.advance(a.id, 'new').ok && orders.get(a.id)!.status === 'ready');
check('stale expectStatus rejected (double tap / 2 staff)', !orders.advance(a.id, 'new').ok);
check('Collected blocked while unpaid', !orders.menu(a.id, TICKET_MENU.collected).ok && orders.get(a.id)!.status === 'ready');
check('Paid cash marks paid', orders.menu(a.id, TICKET_MENU.paidCash).ok && orders.get(a.id)!.payStatus === 'paid');
check('Collected after paid', orders.menu(a.id, TICKET_MENU.collected).ok && orders.get(a.id)!.status === 'collected');
check('collected leaves the queue', !orders.queue('tashkent').some((o) => o.id === a.id));
const b = orders.queue('tashkent')[0];
check('Out of stock → problem, stays in queue', orders.menu(b.id, TICKET_MENU.outOfStock).ok && orders.queue('tashkent')[0].status === 'problem');
check('+10 min note in branch local time (no UTC)', orders.menu(b.id, TICKET_MENU.delay10).ok && /^\+10 min \(told \d\d:\d\d\)$/.test(orders.get(b.id)!.note), orders.get(b.id)!.note);
check('Cancel removes from queue', orders.menu(b.id, TICKET_MENU.cancel).ok && orders.queue('tashkent').length === 0);
check('events emitted for notifier', events.includes('#1:ready') && events.includes('#1:paid') && events.includes('#2:out_of_stock'), events.join(' '));

(await import('../server/src/db.js')).db.close();
rmSync(dbPath, { force: true });
for (const s of ['-wal', '-shm']) rmSync(dbPath + s, { force: true });
process.exit(fail ? 1 : 0);
