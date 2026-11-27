// R1: staff group mirror. One message per order in the branch's staff group,
// EDITED on every change (no spam), with buttons that run the same order engine
// as the glasses. Setup: add the bot to the group, then a paired staff member
// sends /staffhere in it.

import { type Bot, InlineKeyboard } from 'grammy';
import { TICKET_MENU } from '../../../shared/protocol.js';
import { branch, formatMoney } from '../config/branches.js';
import { devices, settings } from '../db.js';
import { formatGram } from '../ton/quote.js';
import type { Order, Orders } from '../orders.js';

const STATUS: Record<Order['status'], string> = {
  new: '🆕 NEW',
  ready: '✅ READY',
  problem: '⚠️ PROBLEM',
  collected: '📦 COLLECTED',
  cancelled: '❌ CANCELLED',
};
const CHANNEL: Record<Order['channel'], string> = { tg_miniapp: 'Telegram', tg_chat: 'Telegram chat', tg_business: 'Telegram DM', whatsapp: 'WhatsApp' };

export function staffChatFor(branchId: string): number | null {
  const v = settings.get(`staff_chat:${branchId}`) ?? (branchId === 'tashkent' ? process.env.STAFF_CHAT_ID : undefined);
  return v ? Number(v) : null;
}

function hhmm(ts: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(ts);
}

export function staffText(o: Order): string {
  const b = branch(o.branchId);
  const total = formatMoney(o.totalFiat, o.currency);
  const gram = o.gram ? formatGram(o.gram.amountNano) : '';
  const pay =
    o.payStatus === 'paid'
      ? o.payMode === 'pickup_cash'
        ? `💰 PAID (cash) · ${total}`
        : `💎 PAID (Gram) · ${total}${o.gram?.txHash && o.gram.txHash !== 'debug' ? ` · tx ${o.gram.txHash.slice(0, 8)}…` : ''}`
      : o.payStatus === 'pending'
        ? `⏳ Waiting for Gram · ${total} ≈ ${gram}`
        : o.payMode === 'pickup_gram'
          ? `UNPAID · ${total} (Gram ≈ ${gram} or cash)`
          : `UNPAID · collect ${total}`;
  return [
    `${o.code} · ${STATUS[o.status]} · ${b.name}`,
    o.items.map((i) => `${i.qty}× ${i.name}`).join(', ') || '(no items)',
    `${CHANNEL[o.channel]} · ${o.customerName} · ${hhmm(o.createdAt, b.tz)}${o.readyAt ? ` · ready ${hhmm(o.readyAt, b.tz)}` : ''}`,
    pay,
    o.note ? `Note: ${o.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Callback data: "o:<orderId>:<action>". Actions mirror the glasses. */
export type StaffAction = 'ready' | 'paid' | 'collected' | 'oos' | 'delay' | 'cancel';

export function staffButtons(o: Order): Array<Array<{ text: string; action: StaffAction }>> {
  if (o.status === 'collected' || o.status === 'cancelled') return [];
  const rows: Array<Array<{ text: string; action: StaffAction }>> = [];
  if (o.status === 'new' || o.status === 'problem') {
    rows.push([{ text: '✅ Ready', action: 'ready' }, { text: '+10 min', action: 'delay' }]);
    rows.push([{ text: 'Out of stock', action: 'oos' }, { text: 'Cancel', action: 'cancel' }]);
  } else {
    rows.push([{ text: '📦 Collected', action: 'collected' }, { text: 'Cancel', action: 'cancel' }]);
  }
  if (o.payStatus !== 'paid') rows.unshift([{ text: '💵 Paid cash', action: 'paid' }]);
  return rows;
}

function keyboard(o: Order): InlineKeyboard | undefined {
  const rows = staffButtons(o);
  if (!rows.length) return undefined;
  const kb = new InlineKeyboard();
  rows.forEach((row, i) => {
    row.forEach((b) => kb.text(b.text, `o:${o.id}:${b.action}`));
    if (i < rows.length - 1) kb.row();
  });
  return kb;
}

/** Runs a staff button through the order engine. */
export function runStaffAction(orders: Orders, orderId: number, action: StaffAction): { ok: boolean; message: string } {
  const o = orders.get(orderId);
  if (!o) return { ok: false, message: 'Order not found' };
  switch (action) {
    case 'ready':
      return orders.advance(orderId, o.status);
    case 'paid':
      return orders.menu(orderId, TICKET_MENU.paidCash);
    case 'collected':
      return orders.menu(orderId, TICKET_MENU.collected);
    case 'oos':
      return orders.menu(orderId, TICKET_MENU.outOfStock);
    case 'delay':
      return orders.menu(orderId, TICKET_MENU.delay10);
    case 'cancel':
      return orders.menu(orderId, TICKET_MENU.cancel);
  }
}

export function attachStaffMirror(bot: Bot, orders: Orders) {
  // Serialise per order: "created" and a fast "ready" must not both send a new message.
  const chains = new Map<number, Promise<void>>();

  async function sync(o: Order) {
    const chat = staffChatFor(o.branchId);
    if (!chat) return;
    const fresh = orders.get(o.id) ?? o; // always render the latest state
    const text = staffText(fresh);
    const reply_markup = keyboard(fresh);
    if (fresh.staffMsgId) {
      try {
        await bot.api.editMessageText(chat, fresh.staffMsgId, text, { reply_markup });
      } catch (e) {
        const msg = (e as Error).message;
        if (msg.includes('message is not modified')) return;
        if (msg.includes('message to edit not found')) {
          const m = await bot.api.sendMessage(chat, text, { reply_markup });
          orders.setStaffMsg(fresh.id, m.message_id);
          return;
        }
        throw e;
      }
    } else {
      const m = await bot.api.sendMessage(chat, text, { reply_markup });
      orders.setStaffMsg(fresh.id, m.message_id);
    }
  }

  orders.on('change', (o: Order) => {
    const prev = chains.get(o.id) ?? Promise.resolve();
    const next = prev.then(() => sync(o)).catch((e) => console.warn('[staff] sync', o.code, (e as Error).message));
    chains.set(o.id, next);
    void next.then(() => chains.get(o.id) === next && chains.delete(o.id));
  });

  bot.command('staffhere', async (ctx) => {
    if (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup') return ctx.reply('Send /staffhere inside your staff group.');
    if (!ctx.from || !devices.isStaff(ctx.from.id)) {
      return ctx.reply('Only staff can do this: pair your glasses with this bot first (/pair in a private chat).');
    }
    const branchId = (ctx.match ?? '').trim().toLowerCase() || 'tashkent';
    let b;
    try {
      b = branch(branchId);
    } catch {
      return ctx.reply(`Unknown branch "${branchId}".`);
    }
    settings.set(`staff_chat:${b.id}`, String(ctx.chat.id));
    return ctx.reply(`This group now gets ${b.name} tickets. Each order is one message, updated as it moves.`);
  });

  bot.callbackQuery(/^o:(\d+):(ready|paid|collected|oos|delay|cancel)$/, async (ctx) => {
    const orderId = Number(ctx.match[1]);
    const action = ctx.match[2] as StaffAction;
    const o = orders.get(orderId);
    // Only the order's own staff group may press its buttons.
    if (!o || ctx.chat?.id !== staffChatFor(o.branchId)) return ctx.answerCallbackQuery({ text: 'Not allowed here' });
    const r = runStaffAction(orders, orderId, action);
    await ctx.answerCallbackQuery({ text: r.message, show_alert: !r.ok });
  });
}
