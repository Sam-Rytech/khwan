// R3: orders from the shop's own Telegram DMs via a Business (Secretary Mode) connection.
//
// The owner connects @KhwanKitchenBot to their account (Telegram Business → Chatbots).
// Customer DMs arrive as business_message updates. The rule-based matcher turns them
// into an order; anything unclear becomes a "CHECK DM" ticket; chit-chat is left to
// the human. Replies go back into the same DM with business_connection_id, which
// Telegram allows within 24 h of the customer's last message.

import type { Bot } from 'grammy';
import { branch, DEFAULT_BRANCH, formatMoney } from '../config/branches.js';
import { settings } from '../db.js';
import type { Order, Orders } from '../orders.js';
import { matchMenu } from '../parse/menuMatch.js';
import { LIMITS } from '../limits.js';

export interface BizConn {
  userId: number; // the business account owner
  branchId: string;
  canReply: boolean;
  enabled: boolean;
}

export function getConn(id: string): BizConn | null {
  const v = settings.get(`biz:${id}`);
  return v ? (JSON.parse(v) as BizConn) : null;
}

function saveConn(id: string, c: BizConn) {
  settings.set(`biz:${id}`, JSON.stringify(c));
}

export type DmPlan =
  | { kind: 'order'; cart: { sku: string; qty: number }[] }
  | { kind: 'check'; cart: { sku: string; qty: number }[]; note: string }
  | { kind: 'ignore' };

/** Pure: what to do with one customer DM. (checked in scripts/check-business.ts) */
export function planDm(text: string, branchId: string): DmPlan {
  const t = (text ?? '').trim();
  if (!t) return { kind: 'ignore' };
  const m = matchMenu(t, branch(branchId).menu);
  if (!m.items.length) return { kind: 'ignore' }; // questions, greetings: a human answers
  if (m.confident) return { kind: 'order', cart: m.items };
  const quote = t.length > 60 ? t.slice(0, 57) + '…' : t;
  return { kind: 'check', cart: m.items, note: `CHECK DM: "${quote}"` };
}

export function dmReceiptText(o: Order, plan: DmPlan): string {
  const total = formatMoney(o.totalFiat, o.currency);
  const items = o.items.map((i) => `${i.qty}× ${i.name}`).join(', ');
  if (plan.kind === 'check') {
    return `Thanks! Order ${o.code} is noted (${items || 'details to confirm'}). A staff member will confirm it here shortly.`;
  }
  return `Got it. Order ${o.code}: ${items} · ${total}, pay at pickup.\nWe'll message you here when it's ready.`;
}

export function attachBusiness(bot: Bot, orders: Orders) {
  bot.on('business_connection', async (ctx) => {
    const c = ctx.businessConnection;
    const prev = getConn(c.id);
    saveConn(c.id, {
      userId: c.user.id,
      branchId: prev?.branchId ?? DEFAULT_BRANCH,
      canReply: !!c.rights?.can_reply,
      enabled: c.is_enabled,
    });
    console.log(`[business] connection ${c.is_enabled ? 'on' : 'off'} · reply ${c.rights?.can_reply ? 'yes' : 'NO'}`);
    // Tell the owner what happens next (private chat with the bot).
    const msg = c.is_enabled
      ? c.rights?.can_reply
        ? 'Connected. Customer DMs that name menu items now become orders on the pass. Unclear ones become "CHECK DM" tickets; questions are left to you.'
        : 'Connected, but without permission to reply. Turn on "reply to messages" for the bot in Telegram Business → Chatbots so customers get confirmations.'
      : 'Disconnected. DMs are no longer turned into orders.';
    await ctx.api.sendMessage(c.user_chat_id, msg).catch(() => {});
  });

  bot.on('business_message', async (ctx) => {
    const m = ctx.businessMessage;
    const bcId = m.business_connection_id;
    if (!bcId || !m.from) return;
    let conn = getConn(bcId);
    if (!conn) {
      // Connected before this server knew about it: fetch once.
      const c = await ctx.api.getBusinessConnection(bcId).catch(() => null);
      if (!c) return;
      conn = { userId: c.user.id, branchId: DEFAULT_BRANCH, canReply: !!c.rights?.can_reply, enabled: c.is_enabled };
      saveConn(bcId, conn);
    }
    if (!conn.enabled || m.from.id === conn.userId) return; // the owner's own messages
    const plan = planDm(m.text ?? m.caption ?? '', conn.branchId);
    if (plan.kind === 'ignore') return;
    if (!LIMITS.ordersPerUser.take(`tg:${m.from.id}`)) return; // spam: leave it to the human

    const o = orders.create({
      branchId: conn.branchId,
      channel: 'tg_business',
      customerRef: { bcId, chatId: m.chat.id },
      customerName: [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') || 'DM customer',
      cart: plan.cart,
      payMode: 'pickup_cash',
      note: plan.kind === 'check' ? plan.note : undefined,
    });
    if (!conn.canReply) return;
    await ctx.api
      .sendMessage(m.chat.id, dmReceiptText(o, plan), { business_connection_id: bcId, reply_parameters: { message_id: m.message_id } })
      .catch((e) => console.warn('[business] reply', o.code, (e as Error).message));
  });
}

/** Notices after creation (ready, out of stock, …) for DM orders go back through the same connection. */
export function sendViaBusiness(bot: Bot, o: Order, text: string) {
  const { bcId, chatId } = o.customerRef;
  if (!bcId || !chatId) return;
  const conn = getConn(bcId);
  if (!conn?.canReply) return;
  void bot.api.sendMessage(chatId, text, { business_connection_id: bcId }).catch((e) => console.warn('[business] notify', o.code, (e as Error).message));
}
