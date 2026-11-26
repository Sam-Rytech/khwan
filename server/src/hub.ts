// Glasses connections for Khwan: pairing (same flow as Horoi), one branch queue
// per device, full queue pushed on every order change, 1 s heartbeats with seq.

import { randomBytes, randomInt } from 'node:crypto';
import type { WebSocket } from 'ws';
import type { ClientMsg, ServerMsg } from '../../shared/protocol.js';
import { branch, DEFAULT_BRANCH } from './config/branches.js';
import { devices } from './db.js';
import { type Order, type Orders, toTicket } from './orders.js';

const PAIR_TTL_MS = 10 * 60_000;
const HB_EVERY_MS = 1_000;

interface Conn {
  ws: WebSocket;
  seq: number;
  token?: string;
  branchId?: string;
  pairCode?: string;
  lastTx: number;
}

type Outgoing = ServerMsg extends infer M ? (M extends { seq: number } ? Omit<M, 'seq'> : M) : never;

export class Hub {
  private conns = new Set<Conn>();
  private codes = new Map<string, { conn: Conn; expiresAt: number }>();

  constructor(private orders: Orders) {
    orders.on('change', (o: Order) => this.pushQueue(o.branchId));
    setInterval(() => this.heartbeat(), HB_EVERY_MS);
  }

  attach(ws: WebSocket) {
    const conn: Conn = { ws, seq: 0, lastTx: 0 };
    this.conns.add(conn);
    ws.on('message', (buf) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(buf.toString());
      } catch {
        return;
      }
      try {
        this.onMessage(conn, msg);
      } catch (e) {
        this.send(conn, { t: 'error', code: 'internal', message: String((e as Error).message) });
      }
    });
    ws.on('close', () => {
      this.conns.delete(conn);
      if (conn.pairCode) this.codes.delete(conn.pairCode);
    });
  }

  private onMessage(conn: Conn, msg: ClientMsg) {
    switch (msg.t) {
      case 'hello': {
        if (msg.deviceToken) {
          const d = devices.get(msg.deviceToken);
          if (!d) return this.send(conn, { t: 'error', code: 'bad_token', message: 'Unknown device, pair again.' });
          conn.token = d.token;
          conn.branchId = d.branch_id;
          return this.sendQueue(conn, true);
        }
        return this.issueCode(conn);
      }
      case 'sync':
        if (!conn.token) return this.issueCode(conn);
        return this.sendQueue(conn, true);
      case 'advance': {
        if (!conn.token) return;
        const r = this.orders.advance(msg.orderId, msg.expectStatus);
        this.send(conn, { t: 'result', ok: r.ok, message: r.message });
        if (!r.ok) this.sendQueue(conn, false); // show the real state
        return;
      }
      case 'menu': {
        if (!conn.token) return;
        const r = this.orders.menu(msg.orderId, msg.itemID);
        this.send(conn, { t: 'result', ok: r.ok, message: r.message });
        if (!r.ok) this.sendQueue(conn, false);
        return;
      }
    }
  }

  private issueCode(conn: Conn) {
    if (conn.pairCode) this.codes.delete(conn.pairCode);
    let code = '';
    do code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    while (this.codes.has(code));
    const expiresAt = Date.now() + PAIR_TTL_MS;
    conn.pairCode = code;
    this.codes.set(code, { conn, expiresAt });
    this.send(conn, { t: 'pair', code, expiresAt });
  }

  /** `/pair 123456 [branch]` from Telegram. */
  claimPair(code: string, chatId: number, label: string, branchId = DEFAULT_BRANCH): { ok: true } | { ok: false; reason: string } {
    try {
      branch(branchId);
    } catch {
      return { ok: false, reason: `Unknown branch "${branchId}".` };
    }
    const entry = this.codes.get(code);
    if (!entry || entry.expiresAt < Date.now() || entry.conn.ws.readyState !== entry.conn.ws.OPEN) {
      if (entry) this.codes.delete(code);
      return { ok: false, reason: 'That code is unknown or expired. Check the glasses for the current code.' };
    }
    this.codes.delete(code);
    const conn = entry.conn;
    conn.pairCode = undefined;
    const token = randomBytes(24).toString('base64url');
    devices.add(token, chatId, branchId, label);
    conn.token = token;
    conn.branchId = branchId;
    this.send(conn, { t: 'paired', deviceToken: token, label });
    return { ok: true };
  }

  private send(conn: Conn, m: Outgoing) {
    if (conn.ws.readyState !== conn.ws.OPEN) return;
    const out = m.t === 'queue' || m.t === 'hb' ? { ...m, seq: ++conn.seq } : m;
    conn.ws.send(JSON.stringify(out));
    conn.lastTx = Date.now();
  }

  /** full=true resets seq (acts as the snapshot after hello/sync). */
  private sendQueue(conn: Conn, full: boolean) {
    if (!conn.branchId) return;
    if (full) conn.seq = -1; // next send → seq 0
    const b = branch(conn.branchId);
    this.send(conn, {
      t: 'queue',
      serverTs: Date.now(),
      branch: b.id,
      branchName: b.name,
      tickets: this.orders.queue(b.id).map(toTicket),
    });
  }

  pushQueue(branchId: string) {
    for (const c of this.conns) if (c.token && c.branchId === branchId) this.sendQueue(c, false);
  }

  private heartbeat() {
    for (const c of this.conns) {
      if (!c.token) continue;
      if (Date.now() - c.lastTx < HB_EVERY_MS - 50) continue;
      this.send(c, { t: 'hb', serverTs: Date.now(), feed: { ok: true, reason: '' } });
    }
  }
}
