// Gram (TON testnet) checks. Run: npx tsx scripts/check-gram.ts
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Cell } from '@ton/core';

const dbPath = join(tmpdir(), `khwan-gram-${Date.now()}.db`);
process.env.DB_PATH = dbPath;
const Q = await import('../server/src/ton/quote.js');
const W = await import('../server/src/ton/watcher.js');
const { Orders } = await import('../server/src/orders.js');
const { payNowWanted } = await import('../server/src/telegram/bot.js');
const { staffText } = await import('../server/src/telegram/staff.js');

let fail = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};

// Quote: 85,000 UZS / 45,000 = 1.888… → rounded UP to 1.89 Gram
check('quote rounds up to 0.01 Gram', Q.quoteNano(85_000, 'UZS') === 1_890_000_000n, Q.formatGram(Q.quoteNano(85_000, 'UZS')));
check('exact quote stays exact', Q.quoteNano(45_000, 'UZS') === 1_000_000_000n);
check('NGN rate', Q.quoteNano(3_500, 'NGN') === 780_000_000n, Q.formatGram(Q.quoteNano(3_500, 'NGN')));
check('tiny orders cost at least 0.01', Q.quoteNano(1, 'UZS') === 10_000_000n);

// Payload: standard text comment (op 0 + text) that wallets display and indexers decode
{
  const s = Cell.fromBase64(Q.commentPayload('KHWAN-42')).beginParse();
  check('payload = op 0 + "KHWAN-42"', s.loadUint(32) === 0 && s.loadStringTail() === 'KHWAN-42');
  const r = Q.payRequest(42, 1_890_000_000n, 'EQshop', 1_000_000);
  check('pay request: testnet, 10-min window, string amount', r.network === '-3' && r.validUntil === 1000 + 600 && r.amountNano === '1890000000' && r.comment === 'KHWAN-42');
}

// Matching
{
  const want: Record<number, { amountNano: string; paid: boolean }> = {
    1: { amountNano: '1000000000', paid: false },
    2: { amountNano: '1890000000', paid: false },
    3: { amountNano: '500000000', paid: true },
  };
  const hits = W.matchPayments(
    [
      { hash: 'a', value: 1_000_000_000n, comment: 'KHWAN-1' }, // exact
      { hash: 'b', value: 1_000_000_000n, comment: 'KHWAN-2' }, // underpaid
      { hash: 'c', value: 900_000_000n, comment: 'KHWAN-3' }, // already paid
      { hash: 'd', value: 5_000_000_000n, comment: 'KHWAN-9' }, // unknown order
      { hash: 'e', value: 5_000_000_000n, comment: 'hello' }, // not ours
      { hash: 'f', value: 2_000_000_000n, comment: ' KHWAN-1 ' }, // duplicate for 1
    ],
    (id) => want[id] ?? null,
  );
  check('exact payment matches', hits.some((h) => h.orderId === 1 && h.hash === 'a'));
  check('underpaid ignored', !hits.some((h) => h.orderId === 2));
  check('already paid / unknown / foreign ignored', hits.length === 1, JSON.stringify(hits));
  const over = W.matchPayments([{ hash: 'x', value: 3_000_000_000n, comment: 'KHWAN-2' }], (id) => want[id] ?? null);
  check('overpaid accepted', over.length === 1 && over[0].orderId === 2);
}

// Parsing the TON Center v3 shape (confirmed live Thu)
{
  const t = W.parseToncenter({
    transactions: [
      { hash: 'h1', description: { aborted: false }, in_msg: { source: '0:AB', value: '1890000000', message_content: { decoded: { type: 'text_comment', comment: 'KHWAN-7' } } } },
      { hash: 'h2', description: { aborted: true }, in_msg: { source: '0:AB', value: '1', message_content: { decoded: { comment: 'KHWAN-8' } } } },
      { hash: 'h3', in_msg: { source: null, value: '0' } },
      { hash: 'h4', in_msg: { source: '0:AB', value: '5', message_content: { decoded: { '@type': 'empty_cell' } } } },
    ],
  });
  check('parse: keeps comment transfers, skips aborted/external/empty', t.length === 1 && t[0].comment === 'KHWAN-7' && t[0].value === 1_890_000_000n);
}

// Parsing v2 getTransactions (the real KHWAN-6 payment, Thu 21:59:56)
{
  const t = W.parseToncenterV2({
    ok: true,
    result: [
      { transaction_id: { hash: 'lr33pp4f' }, in_msg: { source: 'EQAJ9hCYqf', value: '120000000', message: 'KHWAN-6' } },
      { transaction_id: { hash: 'x' }, aborted: true, in_msg: { source: 'EQ', value: '1', message: 'KHWAN-7' } },
      { transaction_id: { hash: 'y' }, in_msg: { source: '', value: '0', message: '' } },
      { transaction_id: { hash: 'z' }, in_msg: { source: 'EQ', value: '5', message: '' } },
    ],
  });
  check('parse v2: real KHWAN-6 payment, skips aborted/external/no-comment', t.length === 1 && t[0].comment === 'KHWAN-6' && t[0].value === 120_000_000n && t[0].hash === 'lr33pp4f');
  const hit = W.matchPayments(t, (id) => (id === 6 ? { amountNano: '120000000', paid: false } : null));
  check('KHWAN-6 0.12 Gram matches its order', hit.length === 1 && hit[0].orderId === 6);
}

// Orders: prepay starts pending with the quote attached BEFORE "created" is announced
{
  const orders = new Orders();
  let seenOnCreate: any = null;
  orders.on('change', (o, ev) => ev === 'created' && (seenOnCreate = o));
  const gram = (o: { id: number; totalFiat: number; currency: 'UZS' | 'NGN' }) => ({
    amountNano: Q.quoteNano(o.totalFiat, o.currency).toString(),
    comment: Q.commentFor(o.id),
    address: 'EQshop',
  });
  const pre = orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: { chatId: 1 }, customerName: 'A', cart: [{ sku: 'plov', qty: 2 }], payMode: 'prepay_gram', gram });
  check('prepay order starts pending', pre.payStatus === 'pending');
  check('quote attached before "created"', seenOnCreate?.gram?.comment === `KHWAN-${pre.id}` && seenOnCreate.gram.amountNano === '2000000000');
  check('created prepay → Pay now offered', payNowWanted(seenOnCreate, 'created'));
  check('staff sees waiting for Gram', staffText(pre).includes('⏳ Waiting for Gram') && staffText(pre).includes('2.00 Gram'));
  orders.markPaid(pre.id, 'TXHASH123456');
  const paid = orders.get(pre.id)!;
  check('watcher hit → PAID with tx', paid.payStatus === 'paid' && paid.gram?.txHash === 'TXHASH123456' && staffText(paid).includes('💎 PAID (Gram)'));
  check('paid → no Pay now', !payNowWanted(paid, 'ready'));

  const pick = orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: { chatId: 1 }, customerName: 'B', cart: [{ sku: 'samsa', qty: 1 }], payMode: 'pickup_gram', gram });
  check('pickup Gram: unpaid, no button on receipt', pick.payStatus === 'unpaid' && !payNowWanted(pick, 'created'));
  check('pickup Gram: Pay now on ready', payNowWanted(orders.advance(pick.id, 'new').order!, 'ready'));
  const cash = orders.create({ branchId: 'tashkent', channel: 'tg_miniapp', customerRef: { chatId: 1 }, customerName: 'C', cart: [{ sku: 'tea', qty: 1 }], payMode: 'pickup_cash' });
  check('cash order: never offered Gram', !payNowWanted(orders.advance(cash.id, 'new').order!, 'ready'));
}

(await import('../server/src/db.js')).db.close();
for (const s of ['', '-wal', '-shm']) rmSync(dbPath + s, { force: true });
process.exit(fail ? 1 : 0);
