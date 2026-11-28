// Telegram bot (grammY): /start with the Mini App button, /pair for the glasses,
// and customer notices for orders that came from Telegram.

import { Bot, InlineKeyboard } from 'grammy';
import { branch, formatMoney } from '../config/branches.js';
import { formatGram } from '../ton/quote.js';
import { devices } from '../db.js';
import type { Hub } from '../hub.js';
import type { Order, OrderEvent, Orders } from '../orders.js';
import { attachStaffMirror } from './staff.js';
import { LIMITS } from '../limits.js';
import { attachBusiness, dmReceiptText, planDm, sendViaBusiness } from './business.js';
import { DEFAULT_BRANCH } from '../config/branches.js';

/** Offer "Pay now" when a Gram order is still unpaid: on receipt (prepay) and when ready (pickup). */
export function payNowWanted(o: Order, ev: OrderEvent): boolean {
  if (o.payStatus === 'paid' || !o.gram) return false;
  if (ev === 'created') return o.payMode === 'prepay_gram';
  return ev === 'ready' || ev === 'delayed';
}

export function itemsLine(o: Order): string {
  return o.items.map((i) => `${i.qty}× ${i.name}`).join(', ');
}

function payLine(o: Order): string {
  const total = formatMoney(o.totalFiat, o.currency);
  const gram = o.gram ? ` ≈ ${formatGram(o.gram.amountNano)} (testnet, demo rate)` : '';
  if (o.payStatus === 'paid') return `Paid (${total})`;
  if (o.payMode === 'pickup_cash') return `Pay at pickup: ${total} cash`;
  if (o.payMode === 'pickup_gram') return `Pay at pickup: ${total}${gram}. Tap "Pay now" any time, or pay cash.`;
  return `Total ${total}${gram}. Waiting for your Gram payment.`;
}

/** Customer-facing text for each event. Returns null when nothing should be sent. */
export function customerText(o: Order, ev: OrderEvent): string | null {
  const b = branch(o.branchId);
  switch (ev) {
    case 'created':
      return [`Order ${o.code} received at ${b.name}.`, itemsLine(o), payLine(o), '', 'We will message you when it is ready.'].join('\n');
    case 'ready':
      return [`Order ${o.code} is ready.`, `Come to the counter at ${b.name}.`, o.payStatus === 'paid' ? '' : payLine(o)]
        .filter(Boolean)
        .join('\n');
    case 'out_of_stock':
      return `Sorry, part of order ${o.code} is out of stock. Staff will sort it out with you at the counter, or reply here.`;
    case 'delayed':
      return `Order ${o.code} needs about 10 more minutes. Sorry for the wait!`;
    case 'paid':
      return `Payment for ${o.code} received.`;
    case 'cancelled':
      return `Order ${o.code} was cancelled. Reply here if this is a mistake.`;
    case 'collected':
      return `Enjoy your meal! Thanks for ordering at ${b.name}.`;
  }
}

export function startBot(token: string, hub: Hub, orders: Orders, publicUrl: string): Bot {
  const bot = new Bot(token);
  const appUrl = `${publicUrl.replace(/\/$/, '')}/app/`;

  bot.command('start', (ctx) => {
    const kb = new InlineKeyboard();
    if (publicUrl.startsWith('https://')) kb.webApp('Open menu', appUrl).row();
    kb.url('About Khwan', 'https://khwan-kitchen.vercel.app');
    return ctx.reply(
      [
        `Assalomu alaykum! This is *${branch('tashkent').name}*, a plov house in Tashkent.`,
        '',
        '*How to order*',
        '1. Tap *Open menu*, pick your dishes and how to pay.',
        '2. Or just type it here, like _2 plov and a green tea_.',
        '3. We message you in this chat when it is ready. Pay at the counter in cash, or with Gram (TON testnet).',
        '',
        '_Kitchen staff: send /pair with the code from the glasses._',
      ].join('\n'),
      { parse_mode: 'Markdown', reply_markup: kb, link_preview_options: { is_disabled: true } },
    );
  });

  bot.command('pair', (ctx) => {
    const [rawCode, branchId] = (ctx.match ?? '').trim().split(/\s+/);
    const code = (rawCode ?? '').replace(/\D/g, '');
    if (code.length !== 6) return ctx.reply('Send the 6-digit code from the glasses, e.g. `/pair 123456`.', { parse_mode: 'Markdown' });
    // Codes are 6 digits: cap wrong guesses per chat so they cannot be brute-forced.
    const key = `pair:${ctx.chat.id}`;
    const wait = LIMITS.pairFailsPerChat.retryAfter(key);
    if (wait) return ctx.reply(`Too many wrong codes. Try again in ${Math.ceil(wait / 60)} min.`);
    const r = hub.claimPair(code, ctx.chat.id, ctx.from?.first_name ?? 'glasses', branchId || undefined);
    if (!r.ok) LIMITS.pairFailsPerChat.take(key);
    return ctx.reply(r.ok ? 'Glasses paired. New orders will appear on them.' : r.reason);
  });

  bot.command('unpair', (ctx) => {
    devices.removeByChat(ctx.chat.id);
    return ctx.reply('All glasses unpaired from this chat.');
  });

  // Customer notices for Mini App orders. (Business DMs and WhatsApp reply on their own channel: R3/R4.)
  orders.on('change', (o: Order, ev: OrderEvent) => {
    // DM orders: the receipt is the DM reply itself; later notices go through the business connection.
    if (o.channel === 'tg_business') {
      const text = ev === 'created' ? null : customerText(o, ev);
      if (text) sendViaBusiness(bot, o, text);
      return;
    }
    if ((o.channel !== 'tg_miniapp' && o.channel !== 'tg_chat') || !o.customerRef.chatId) return;
    // Typed orders already got their receipt as the reply to their message.
    if (o.channel === 'tg_chat' && ev === 'created') return;
    const text = customerText(o, ev);
    if (!text) return;
    // "Pay now" opens the Mini App payment page for this order (TON Connect, testnet).
    const kb =
      payNowWanted(o, ev) && publicUrl.startsWith('https://')
        ? new InlineKeyboard().webApp('Pay now with Gram', `${appUrl}?pay=${o.id}`)
        : undefined;
    bot.api
      .sendMessage(o.customerRef.chatId, text, { reply_markup: kb })
      .catch((e) => console.warn('[telegram] notify', o.code, e.message));
  });

  attachStaffMirror(bot, orders);
  attachBusiness(bot, orders);

  // Free path (no Telegram Premium needed): customers just type their order to the bot.
  // Same rule-based reader as Business DMs. Registered after commands, so /start etc. win.
  bot.on('message:text', async (ctx) => {
    if (ctx.chat.type !== 'private' || ctx.message.text.startsWith('/')) return;
    const plan = planDm(ctx.message.text, DEFAULT_BRANCH);
    if (plan.kind !== 'ignore' && !LIMITS.ordersPerUser.take(`tg:${ctx.from.id}`)) {
      return ctx.reply('Too many orders in a short time. Please wait a few minutes.');
    }
    if (plan.kind === 'ignore') {
      const kb = publicUrl.startsWith('https://') ? new InlineKeyboard().webApp('Open menu', appUrl) : undefined;
      return ctx.reply('To order, tap the menu, or just type it, e.g. "2 plov and a green tea".', { reply_markup: kb });
    }
    const o = orders.create({
      branchId: DEFAULT_BRANCH,
      channel: 'tg_chat',
      customerRef: { chatId: ctx.chat.id },
      customerName: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') || 'Telegram customer',
      cart: plan.cart,
      payMode: 'pickup_cash',
      note: plan.kind === 'check' ? plan.note : undefined,
    });
    await ctx.reply(dmReceiptText(o, plan).replace(' here when', ' in this chat when'), { reply_parameters: { message_id: ctx.message.message_id } });
  });

  bot.catch((e) => console.error('[telegram]', e.message));
  void bot.api.setMyCommands([
    { command: 'start', description: 'Open the menu' },
    { command: 'pair', description: 'Staff: pair glasses with a code' },
    { command: 'staffhere', description: 'Staff: send tickets to this group' },
  ]);
  if (publicUrl.startsWith('https://')) {
    void bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Menu', web_app: { url: appUrl } } }).catch(() => {});
  }
  void bot.start({
    drop_pending_updates: true,
    // Business updates must be requested explicitly alongside the usual ones.
    allowed_updates: ['message', 'callback_query', 'business_connection', 'business_message', 'edited_business_message'], onStart: (me) => console.log(`[telegram] @${me.username} polling`) });
  return bot;
}
