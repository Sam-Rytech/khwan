// Limits + privacy purge checks. Run: npx tsx scripts/check-limits.ts
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dbPath = join(tmpdir(), `khwan-limits-${Date.now()}.db`);
process.env.DB_PATH = dbPath;
const { RateLimiter, LIMITS, BODY_LIMIT_BYTES, ORDER_RETENTION_DAYS } = await import('../server/src/limits.js');
const { Orders } = await import('../server/src/orders.js');
const { db } = await import('../server/src/db.js');

let fail = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};

const t0 = 1_800_000_000_000;
const rl = new RateLimiter(5, 10 * 60_000);
const five = [0, 1, 2, 3, 4].map((k) => rl.take('u', t0 + k * 1000));
check('5 orders in 10 min allowed', five.every(Boolean));
check('6th refused', !rl.take('u', t0 + 6000));
check('refusal is not counted (no lockout spiral)', rl.retryAfter('u', t0 + 6000) === 594, String(rl.retryAfter('u', t0 + 6000)));
check('other users unaffected', rl.take('v', t0 + 6000));
check('window slides: allowed again after 10 min', rl.take('u', t0 + 10 * 60_000 + 1));
check('limits are the documented values', LIMITS.ordersPerUser !== undefined && BODY_LIMIT_BYTES === 16_384 && ORDER_RETENTION_DAYS === 7);

const orders = new Orders();
const mk = (status: string, ageDays: number) => {
  const o = orders.create({ branchId: 'tashkent', channel: 'tg_chat', customerRef: { chatId: 1 }, customerName: 'X', cart: [{ sku: 'tea', qty: 1 }], payMode: 'pickup_cash' });
  db.prepare('UPDATE orders SET status = ?, created_at = ? WHERE id = ?').run(status, Date.now() - ageDays * 86_400_000, o.id);
  return o.id;
};
const oldDone = mk('collected', 8);
const oldCancelled = mk('cancelled', 30);
const oldOpen = mk('new', 9); // still at the pass: never purged
const recentDone = mk('collected', 2);
const n = orders.purgeFinished(7);
check('purge removes finished orders older than 7 days', n === 2 && !orders.get(oldDone) && !orders.get(oldCancelled), `removed ${n}`);
check('purge keeps open and recent orders', !!orders.get(oldOpen) && !!orders.get(recentDone));

db.close();
for (const s of ['', '-wal', '-shm']) rmSync(dbPath + s, { force: true });
process.exit(fail ? 1 : 0);
