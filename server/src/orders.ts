// Order engine: one queue per branch + state machine.
//
//   new ──tap──▶ ready ──menu "Collected"──▶ collected
//    │             │   (Collected blocked while unpaid, unless "Paid cash" first)
//    └─ menu: Out of stock / +10 min ──▶ problem / note (customer told, stays in queue)
//    any open ── menu: Cancel ──▶ cancelled
//
// Every change emits 'change' (branchId, order) so the hub, notifier and staff
// mirror can react. Customer messages go out on the channel the order came from.

import { EventEmitter } from 'node:events';
import type { Channel, OrderStatus, PayMode, PayStatus, TicketView } from '../../shared/protocol.js';
import { TICKET_MENU } from '../../shared/protocol.js';
import { branch } from './config/branches.js';
import { db } from './db.js';

export interface OrderItem {
  sku: string;
  name: string;
  qty: number;
  price: number;
}

/** Gram payment expected/received for an order (R2, testnet). */
export interface GramInfo {
  amountNano: string;
  comment: string;
  address: string;
  txHash?: string;
}

export interface CustomerRef {
  chatId?: number; // tg_miniapp
  bcId?: string; // tg_business connection id
  phone?: string; // whatsapp
}

export interface Order {
  id: number;
  branchId: string;
  num: number;
  code: string;
  channel: Channel;
  customerRef: CustomerRef;
  customerName: string;
  items: OrderItem[];
  totalFiat: number;
  currency: 'UZS' | 'NGN';
  payMode: PayMode;
  payStatus: PayStatus;
  status: OrderStatus;
  note: string;
  staffMsgId: number | null;
  gram: GramInfo | null;
  createdAt: number;
  readyAt: number;
  collectedAt: number;
}

/** What happened, so notifiers know what to tell whom. */
export type OrderEvent =
  | 'created'
  | 'ready'
  | 'collected'
  | 'out_of_stock'
  | 'delayed'
  | 'paid'
  | 'cancelled';

function rowToOrder(r: any): Order {
  return {
    id: r.id,
    branchId: r.branch_id,
    num: r.num,
    code: `#${r.num}`,
    channel: r.channel,
    customerRef: JSON.parse(r.customer_ref),
    customerName: r.customer_name,
    items: JSON.parse(r.items),
    totalFiat: r.total_fiat,
    currency: r.currency,
    payMode: r.pay_mode,
    payStatus: r.pay_status,
    status: r.status,
    note: r.note,
    staffMsgId: r.staff_msg_id ?? null,
    gram: r.gram ? JSON.parse(r.gram) : null,
    createdAt: r.created_at,
    readyAt: r.ready_at,
    collectedAt: r.collected_at,
  };
}

const OPEN: OrderStatus[] = ['new', 'ready', 'problem'];

export class Orders extends EventEmitter {
  get(id: number): Order | undefined {
    const r = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    return r ? rowToOrder(r) : undefined;
  }

  /** Open tickets for a branch, oldest first. */
  queue(branchId: string): Order[] {
    return (
      db
        .prepare(`SELECT * FROM orders WHERE branch_id = ? AND status IN ('new','ready','problem') ORDER BY created_at, id`)
        .all(branchId) as any[]
    ).map(rowToOrder);
  }

  create(input: {
    branchId: string;
    channel: Channel;
    customerRef: CustomerRef;
    customerName: string;
    cart: { sku: string; qty: number }[];
    payMode: PayMode;
    note?: string;
    /** Expected Gram payment, attached BEFORE 'created' is announced. */
    gram?: (o: { id: number; totalFiat: number; currency: 'UZS' | 'NGN' }) => GramInfo;
  }): Order {
    const b = branch(input.branchId);
    const items: OrderItem[] = [];
    for (const c of input.cart) {
      const m = b.menu.find((x) => x.sku === c.sku);
      const qty = Math.floor(Number(c.qty));
      if (!m || !(qty > 0) || qty > 50) throw new Error(`bad cart line ${c.sku}×${c.qty}`);
      const existing = items.find((i) => i.sku === m.sku);
      if (existing) existing.qty += qty;
      else items.push({ sku: m.sku, name: m.name, qty, price: m.price });
    }
    if (!items.length && !input.note) throw new Error('empty cart');
    const total = items.reduce((a, i) => a + i.qty * i.price, 0);
    const now = Date.now();
    // Per-branch counter that restarts each UTC day, like a paper ticket roll, but never
    // reuses a number that is still open at the pass (two "#1" tickets = wrong food handed over).
    const dayStart = now - (now % 86_400_000);
    const { n } = db
      .prepare(
        `SELECT COALESCE(MAX(num), 0) AS n FROM orders
         WHERE branch_id = ? AND (created_at >= ? OR status IN ('new','ready','problem'))`,
      )
      .get(input.branchId, dayStart) as { n: number };
    const r = db
      .prepare(
        `INSERT INTO orders (branch_id, num, channel, customer_ref, customer_name, items, total_fiat, currency,
                             pay_mode, pay_status, status, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
      )
      .run(
        input.branchId,
        n + 1,
        input.channel,
        JSON.stringify(input.customerRef),
        input.customerName.slice(0, 40),
        JSON.stringify(items),
        total,
        b.currency,
        input.payMode,
        input.payMode === 'prepay_gram' ? 'pending' : 'unpaid',
        input.note ?? '',
        now,
      );
    const id = Number(r.lastInsertRowid);
    if (input.gram) this.setGram(id, input.gram({ id, totalFiat: total, currency: b.currency }));
    const order = this.get(id)!;
    this.emit('change', order, 'created' satisfies OrderEvent);
    return order;
  }

  private update(id: number, fields: Record<string, unknown>) {
    const keys = Object.keys(fields);
    db.prepare(`UPDATE orders SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(
      ...(Object.values(fields) as any[]),
      id,
    );
  }

  /** Privacy: finished orders (collected / cancelled) are deleted after `days`. Returns how many. */
  purgeFinished(days: number, now = Date.now()): number {
    const r = db
      .prepare(`DELETE FROM orders WHERE status IN ('collected','cancelled') AND created_at < ?`)
      .run(now - days * 86_400_000);
    return Number(r.changes);
  }

  setGram(id: number, gram: GramInfo) {
    this.update(id, { gram: JSON.stringify(gram) });
  }

  setStaffMsg(id: number, msgId: number) {
    this.update(id, { staff_msg_id: msgId });
  }

  /**
   * Tap on the glasses. `expectStatus` prevents double-advancing when two people
   * work the same queue: if the status already changed, nothing happens.
   */
  advance(id: number, expectStatus: OrderStatus): { ok: boolean; message: string; order?: Order } {
    const o = this.get(id);
    if (!o) return { ok: false, message: 'Order not found' };
    if (o.status !== expectStatus) return { ok: false, message: `${o.code} is already ${o.status}`, order: o };
    if (o.status === 'new' || o.status === 'problem') {
      this.update(id, { status: 'ready', ready_at: Date.now(), note: '' });
      const n = this.get(id)!;
      this.emit('change', n, 'ready' satisfies OrderEvent);
      return { ok: true, message: `${o.code} READY`, order: n };
    }
    return { ok: false, message: `${o.code} is ${o.status}`, order: o };
  }

  /** Contextual menu actions from the glasses (or staff group buttons). */
  menu(id: number, itemID: number): { ok: boolean; message: string; order?: Order } {
    const o = this.get(id);
    if (!o) return { ok: false, message: 'Order not found' };
    if (!OPEN.includes(o.status)) return { ok: false, message: `${o.code} is ${o.status}` };
    let ev: OrderEvent;
    switch (itemID) {
      case TICKET_MENU.outOfStock:
        this.update(id, { status: 'problem', note: 'Out of stock: customer told' });
        ev = 'out_of_stock';
        break;
      case TICKET_MENU.delay10:
        // Local time of the branch: staff at a Tashkent pass don't think in UTC.
        this.update(id, {
          note: `+10 min (told ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: branch(o.branchId).tz }).format(Date.now())})`,
        });
        ev = 'delayed';
        break;
      case TICKET_MENU.paidCash:
        if (o.payStatus === 'paid') return { ok: false, message: `${o.code} already paid` };
        this.update(id, { pay_status: 'paid', pay_mode: o.payMode === 'prepay_gram' ? o.payMode : 'pickup_cash' });
        ev = 'paid';
        break;
      case TICKET_MENU.collected:
        if (o.payStatus !== 'paid') return { ok: false, message: `${o.code} UNPAID: mark Paid cash first` };
        this.update(id, { status: 'collected', collected_at: Date.now() });
        ev = 'collected';
        break;
      case TICKET_MENU.cancel:
        this.update(id, { status: 'cancelled' });
        ev = 'cancelled';
        break;
      default:
        return { ok: false, message: `Unknown menu item ${itemID}` };
    }
    const n = this.get(id)!;
    this.emit('change', n, ev);
    return { ok: true, message: `${o.code} ${ev.replace('_', ' ')}`, order: n };
  }

  /** Payment watcher (R2) / Telegram "Pay now" confirmation. */
  markPaid(id: number, txHash?: string) {
    const o = this.get(id);
    if (!o || o.payStatus === 'paid') return;
    const fields: Record<string, unknown> = { pay_status: 'paid' };
    if (txHash && o.gram) fields.gram = JSON.stringify({ ...o.gram, txHash });
    // Paid with Gram at pickup: record how it was actually paid.
    if (o.payMode === 'pickup_cash' && txHash) fields.pay_mode = 'pickup_gram';
    this.update(id, fields);
    this.emit('change', this.get(id)!, 'paid' satisfies OrderEvent);
  }
}

export function toTicket(o: Order): TicketView {
  return {
    id: o.id,
    code: o.code,
    branchId: o.branchId,
    branchName: branch(o.branchId).name,
    channel: o.channel,
    customerName: o.customerName,
    items: o.items.map((i) => ({ name: i.name, qty: i.qty })),
    totalFiat: o.totalFiat,
    currency: o.currency,
    payMode: o.payMode,
    payStatus: o.payStatus,
    status: o.status,
    note: o.note,
    createdAt: o.createdAt,
    readyAt: o.readyAt,
  };
}
