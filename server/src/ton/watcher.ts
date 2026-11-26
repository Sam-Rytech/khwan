// Polls the shop's testnet wallet and marks orders PAID when a transfer with
// comment "KHWAN-<orderId>" and enough value arrives.
//
// Source: TON Center **v2** getTransactions (reads the chain via liteservers).
// v3 is an index and was seen lagging on testnet (Thu 26 Nov: a confirmed
// payment stayed invisible in v3 for minutes), so it is only a fallback.

import type { Orders } from '../orders.js';

const BASE = process.env.TON_API_BASE ?? 'https://testnet.toncenter.com/api';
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

/** v2 getTransactions: result[].in_msg.{source,value,message}, transaction_id.hash. */
export function parseToncenterV2(json: any): IncomingTransfer[] {
  const out: IncomingTransfer[] = [];
  for (const tx of json?.result ?? []) {
    const m = tx.in_msg;
    if (!m || !m.source) continue; // external messages have no source
    if (tx.aborted === true) continue;
    if (typeof m.message !== 'string' || !m.message) continue;
    out.push({ hash: String(tx.transaction_id?.hash ?? ''), value: BigInt(m.value ?? '0'), comment: m.message });
  }
  return out;
}

/** v3 transactions (fallback): in_msg.value, in_msg.message_content.decoded.comment. */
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
      const headers: Record<string, string> = {};
      if (process.env.TONCENTER_KEY) headers['X-API-Key'] = process.env.TONCENTER_KEY;
      let transfers: IncomingTransfer[];
      try {
        const res = await fetch(`${BASE}/v2/getTransactions?address=${encodeURIComponent(address)}&limit=50`, { headers });
        const j = (await res.json()) as any;
        if (!res.ok || j.ok === false) throw new Error(`v2 HTTP ${res.status} ${j.error ?? ''}`);
        transfers = parseToncenterV2(j);
      } catch (e) {
        // Fallback to the v3 index (may lag, but better than nothing).
        const res = await fetch(`${BASE}/v3/transactions?account=${encodeURIComponent(address)}&limit=50&sort=desc`, { headers });
        if (!res.ok) throw new Error(`${(e as Error).message}; v3 HTTP ${res.status}`);
        transfers = parseToncenter(await res.json());
      }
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
