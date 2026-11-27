// One ticket at a time, oldest first (that's how passes work).
//
// #14  OSHXONA                 3 waiting   ● LIVE 0s
// 2× Plov · 1× Samsa · 2× Green tea
// TELEGRAM · Aziz · 6 min ago
// UNPAID · COLLECT 85,000 UZS          (or PAID · Gram)
// Tap = READY            Hold = options

import { TICKET_MENU, type TicketView } from '../../../shared/protocol';
import type { Freshness } from '../g2/freshness';
import type { MenuItem } from '../g2/menu';
import type { Screen } from '../g2/screen';
import { ago, clip, lines } from '../g2/text';

const LINE_CHARS = 40;

/**
 * Greedy wrap of "2× Plov" chunks joined by " · ". If the order needs more lines than
 * allowed, the last line says how many DISHES are hidden (staff count dishes, not lines).
 */
export function wrapItems(items: { name: string; qty: number }[], maxLines: number): string[] {
  const out: { text: string; count: number }[] = [];
  let cur = { text: '', count: 0 };
  for (const it of items) {
    const chunk = `${it.qty}× ${it.name}`;
    const next = cur.text ? `${cur.text} · ${chunk}` : chunk;
    if (next.length > LINE_CHARS && cur.text) {
      out.push(cur);
      cur = { text: chunk, count: 1 };
    } else cur = { text: next, count: cur.count + 1 };
  }
  if (cur.text) out.push(cur);
  if (out.length <= maxLines) return out.map((l) => l.text);
  const shown = out.slice(0, maxLines - 1);
  const hidden = items.length - shown.reduce((a, l) => a + l.count, 0);
  return [...shown.map((l) => l.text), `+ ${hidden} more item${hidden > 1 ? 's' : ''} (see staff chat)`];
}

const CHANNEL: Record<TicketView['channel'], string> = {
  tg_miniapp: 'TELEGRAM',
  tg_chat: 'TG CHAT',
  tg_business: 'TG DM',
  whatsapp: 'WHATSAPP',
};

function money(n: number, cur: string) {
  return `${Math.round(n).toLocaleString('en-US')} ${cur}`;
}

export function payText(t: TicketView): string {
  // Plain words: the G2 font has no tick glyph, and words read fine at a glance.
  if (t.payStatus === 'paid') return t.payMode === 'pickup_cash' ? 'PAID · cash' : 'PAID · Gram';
  if (t.payStatus === 'pending') return `WAITING FOR GRAM · ${money(t.totalFiat, t.currency)}`;
  if (t.payMode === 'pickup_gram') return `UNPAID · ${money(t.totalFiat, t.currency)} · Gram or cash`;
  return `UNPAID · COLLECT ${money(t.totalFiat, t.currency)}`;
}

function hint(t: TicketView, locked: boolean): string {
  if (locked) return 'LOCKED · waiting for live data';
  if (t.status === 'ready') return t.payStatus === 'paid' ? 'READY · Tap = next   Hold = Collected' : 'READY · Tap = next   Hold = Paid cash';
  if (t.status === 'problem') return 'PROBLEM · Tap = READY   Hold = options';
  return 'Tap = READY          Hold = options';
}

export function ticketMenu(locked: boolean): MenuItem[] {
  return [
    { id: TICKET_MENU.outOfStock, label: 'Out of stock', locked },
    { id: TICKET_MENU.delay10, label: '+10 min delay', locked },
    { id: TICKET_MENU.paidCash, label: 'Paid cash', locked },
    { id: TICKET_MENU.collected, label: 'Collected', locked },
    { id: TICKET_MENU.cancel, label: 'Cancel order', locked },
  ];
}

export function ticketScreen(opts: {
  t: TicketView;
  idx: number;
  total: number;
  fresh: Freshness;
  flash?: string;
}): Screen {
  const { t, idx, total, fresh } = opts;
  const waiting = total > 1 ? `${idx + 1}/${total}` : '1 open';
  const status = t.status === 'ready' ? '  READY' : t.status === 'problem' ? '  PROBLEM' : '';
  const body = lines(
    // The body fits 5 lines: with a note, items get 2 lines and the note exactly one.
    ...wrapItems(t.items, t.note ? 2 : 3),
    t.note ? clip(`Note: ${t.note}`, 52) : false,
    `${CHANNEL[t.channel]} · ${t.customerName} · ${ago(Date.now() - t.createdAt)} ago`,
  );
  return {
    key: 'ticket',
    boxes: [
      { id: 1, name: 'head', x: 16, y: 8, w: 400, h: 36, content: `${t.code}${status}  ${t.branchName.toUpperCase()}   ${waiting}` },
      { id: 2, name: 'badge', x: 420, y: 8, w: 148, h: 36, content: fresh.badge() },
      { id: 3, name: 'body', x: 16, y: 52, w: 544, h: 136, capture: true, content: body },
      { id: 4, name: 'pay', x: 16, y: 192, w: 544, h: 40, content: payText(t) },
      { id: 5, name: 'hint', x: 16, y: 240, w: 544, h: 40, color: 3, content: opts.flash ?? hint(t, fresh.locked) },
    ],
    menu: ticketMenu(fresh.locked),
  };
}

export function emptyScreen(branchName: string, fresh: Freshness, flash?: string): Screen {
  return {
    key: 'empty',
    boxes: [
      { id: 1, name: 'head', x: 16, y: 8, w: 400, h: 36, content: branchName.toUpperCase() },
      { id: 2, name: 'badge', x: 420, y: 8, w: 148, h: 36, content: fresh.badge() },
      { id: 3, name: 'body', x: 16, y: 96, w: 544, h: 100, capture: true, content: lines('No open orders', 'New orders appear here instantly.') },
      { id: 4, name: 'hint', x: 16, y: 240, w: 544, h: 40, color: 3, content: flash ?? (fresh.locked ? `LOCKED · ${fresh.reason}` : 'Double-tap = exit') },
    ],
  };
}

export function messageScreen(title: string, body: string): Screen {
  return {
    key: 'message',
    boxes: [
      { id: 1, name: 'msg-title', x: 24, y: 24, w: 528, h: 40, content: title },
      { id: 2, name: 'msg-body', x: 24, y: 80, w: 528, h: 180, capture: true, content: body },
    ],
  };
}
