// Polls the shop's testnet wallet (TON Center v3) and marks orders PAID when a
// transfer with comment "KHWAN-<orderId>" and enough value arrives.
// Endpoint shape confirmed Thu 26 Nov: in_msg.value, in_msg.message_content.decoded.comment.

import type { Orders } from '../orders.js';

const API = process.env.TON_API ?? 'https://testnet.toncenter.com/api/v3';
const EVERY_MS = 5_000;

export interface IncomingTransfer {
  hash: string;
  value: bigint;
  comment: string;
}

/** Pure: which orders do these transfers pay? (checked in scripts/check-gram.ts) */
export function matchPayments(
  transfers: IncomingTransfer[],
  lookup: (orderId: number) => { amountNano: string; paid: boolean } | null,
): { orderId: number; hash: string }[] {
  const out: { orderId: number; hash: string }[] = [];
  const seen = new Set<number>();
  for (const t of transfers) {
    const m = /^KHWAN-(\d+)$/.exec(t.comment.trim());
    if (!m) continue;
    const orderId = Number(m[1]);
    if (seen.has(orderId)) continue;
    const want = lookup(orderId);
    if (!want || want.paid) continue;
    if (t.value < BigInt(want.amountNano)) continue; // underpaid: ignore (staff can still take cash)
    seen.add(orderId);
    out.push({ orderId, hash: t.hash });
  }
  return out;
}

export function parseToncenter(json: any): IncomingTransfer[] {
  const out: IncomingTransfer[] = [];
  for (const tx of json?.transactions ?? []) {
    const m = tx.in_msg;
    if (!m || !m.source) continue; // external messages have no source
    if (tx.description?.aborted) continue;
    const comment = m.message_content?.decoded?.comment;
    if (typeof comment !== 'string') continue;
    out.push({ hash: String(tx.hash), value: BigInt(m.value ?? '0'), comment });
  }
  return out;
}

export function startWatcher(orders: Orders, address: string) {
  let busy = false;
  let lastError = '';
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const url = `${API}/transactions?account=${encodeURIComponent(address)}&limit=50&sort=desc`;
      const headers: Record<string, string> = {};
      if (process.env.TONCENTER_KEY) headers['X-API-Key'] = process.env.TONCENTER_KEY;
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const transfers = parseToncenter(await res.json());
      const hits = matchPayments(transfers, (id) => {
        const o = orders.get(id);
        if (!o || !o.gram) return null;
        return { amountNano: o.gram.amountNano, paid: o.payStatus === 'paid' };
      });
      for (const h of hits) {
        orders.markPaid(h.orderId, h.hash);
        console.log(`[ton] order ${h.orderId} paid · tx ${h.hash.slice(0, 10)}…`);
      }
      lastError = '';
    } catch (e) {
      const msg = (e as Error).message;
      if (msg !== lastError) console.warn('[ton] watcher', msg); // log each new error once
      lastError = msg;
    } finally {
      busy = false;
    }
  };
  setInterval(tick, EVERY_MS);
  void tick();
  console.log(`[ton] watching ${address.slice(0, 6)}…${address.slice(-4)} on testnet every ${EVERY_MS / 1000}s`);
}
