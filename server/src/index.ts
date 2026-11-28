// Khwan server: Mini App at /app/, glasses app at /g2/, glasses WebSocket at /ws,
// checkout API, Telegram bot. One process, one origin.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify from 'fastify';
import type { CheckoutRequest, CheckoutResponse } from '../../shared/protocol.js';

try {
  process.loadEnvFile('.env');
} catch {
  /* production: Fly secrets */
}

const { BRANCHES, branch, DEFAULT_BRANCH } = await import('./config/branches.js');
const { Orders } = await import('./orders.js');
const { Hub } = await import('./hub.js');
const { startBot } = await import('./telegram/bot.js');
const { validateInitData } = await import('./telegram/initdata.js');
const { gramEnabled, shopAddress, quoteNano, commentFor, payRequest, DEMO_RATE } = await import('./ton/quote.js');
const { startWatcher } = await import('./ton/watcher.js');
const { LIMITS, BODY_LIMIT_BYTES, ORDER_RETENTION_DAYS } = await import('./limits.js');

const PORT = Number(process.env.PORT ?? 8090);
const TOKEN = process.env.TELEGRAM_TOKEN ?? '';
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://localhost:${PORT}`;
const DEV_FAKE = process.env.DEV_FAKE_INITDATA === '1';

const orders = new Orders();
const hub = new Hub(orders);
if (shopAddress()) startWatcher(orders, shopAddress()!);
else console.warn('[ton] SHOP_TESTNET_ADDR not set: Gram payments disabled');

function newGram(o: { id: number; totalFiat: number; currency: 'UZS' | 'NGN' }) {
  return { amountNano: quoteNano(o.totalFiat, o.currency).toString(), comment: commentFor(o.id), address: shopAddress()! };
}

/** Attach the expected Gram payment to an order (amount from the demo rate) and return the request. */
function gramRequestFor(orderId: number) {
  const o = orders.get(orderId)!;
  const address = shopAddress()!;
  let gram = o.gram;
  if (!gram) {
    gram = { ...newGram(o), address };
    orders.setGram(o.id, gram);
  }
  return payRequest(o.id, BigInt(gram.amountNano), gram.address);
}

type TgUserLite = { id: number; first_name: string };
function userFrom(initData: string | undefined): { ok: true; user: TgUserLite } | { ok: false; error: string } {
  if (TOKEN && initData) {
    const v = validateInitData(initData, TOKEN);
    return v.ok ? { ok: true, user: v.user } : { ok: false, error: `Telegram check failed: ${v.reason}` };
  }
  if (DEV_FAKE) return { ok: true, user: { id: 0, first_name: 'Browser test' } };
  return { ok: false, error: 'Open this menu from Telegram.' };
}
if (TOKEN) startBot(TOKEN, hub, orders, PUBLIC_URL);
else console.warn('[telegram] TELEGRAM_TOKEN not set; pair via POST /debug/pair');

// Privacy: delete finished orders after the retention period (on start, then hourly).
const purge = () => {
  const n = orders.purgeFinished(ORDER_RETENTION_DAYS);
  if (n) console.log(`[privacy] purged ${n} finished orders older than ${ORDER_RETENTION_DAYS} days`);
};
purge();
setInterval(purge, 60 * 60_000);

const app = Fastify({ logger: { level: 'warn' }, bodyLimit: BODY_LIMIT_BYTES });

// Per-IP cap on the public API. Behind Fly, fly-client-ip is set by Fly's proxy and cannot be faked.
app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/api/')) return;
  const ip = String(req.headers['fly-client-ip'] ?? req.ip);
  if (!LIMITS.apiPerIp.take(`ip:${ip}`)) {
    return reply.code(429).header('retry-after', String(LIMITS.apiPerIp.retryAfter(`ip:${ip}`))).send({ ok: false, error: 'Too many requests. Try again in a minute.' });
  }
});
await app.register(fastifyWebsocket);

app.get('/ws', { websocket: true }, (socket) => hub.attach(socket));
app.get('/health', async () => ({ server: 'ok' }));

// Menu for the Mini App (public).
app.get('/api/menu/:branchId', async (req, reply) => {
  const { branchId } = req.params as { branchId: string };
  const b = BRANCHES[branchId];
  if (!b) return reply.code(404).send({ error: 'unknown branch' });
  return {
    id: b.id,
    name: b.name,
    city: b.city,
    currency: b.currency,
    menu: b.menu.map(({ sku, name, price, desc }) => ({ sku, name, price, desc: desc ?? '' })),
    gram: { enabled: gramEnabled(), rate: DEMO_RATE[b.currency] },
  };
});

// Checkout: initData is validated before any order exists.
app.post('/api/order', async (req, reply): Promise<CheckoutResponse> => {
  const body = (req.body ?? {}) as Partial<CheckoutRequest>;
  const u = userFrom(body.initData);
  if (!u.ok) {
    reply.code(401);
    return { ok: false, error: u.error };
  }
  const user = u.user;
  if (user.id && !LIMITS.ordersPerUser.take(`tg:${user.id}`)) {
    reply.code(429);
    return { ok: false, error: 'Too many orders in a short time. Please wait a few minutes.' };
  }
  const payMode = body.payMode ?? 'pickup_cash';
  if (payMode !== 'pickup_cash' && !gramEnabled()) {
    reply.code(400);
    return { ok: false, error: 'Gram payments are not set up yet. Choose cash.' };
  }
  if (!['pickup_cash', 'pickup_gram', 'prepay_gram'].includes(payMode)) {
    reply.code(400);
    return { ok: false, error: 'bad payMode' };
  }
  try {
    const b = branch(body.branchId ?? DEFAULT_BRANCH);
    const o = orders.create({
      branchId: b.id,
      channel: 'tg_miniapp',
      customerRef: user.id ? { chatId: user.id } : {},
      customerName: user.first_name,
      cart: Array.isArray(body.cart) ? body.cart : [],
      payMode,
      gram: payMode === 'pickup_cash' ? undefined : newGram,
    });
    // Gram orders carry the expected payment; prepay returns the TON Connect request right away.
    const pay = payMode === 'pickup_cash' ? undefined : gramRequestFor(o.id);
    return { ok: true, code: o.code, orderId: o.id, total: o.totalFiat, currency: o.currency, pay: payMode === 'prepay_gram' ? pay : undefined };
  } catch (e) {
    reply.code(400);
    return { ok: false, error: (e as Error).message };
  }
});

// "Pay now" for an existing order (pay-at-pickup with Gram, or a prepay retry).
app.post('/api/pay/:id', async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const u = userFrom((req.body as { initData?: string } | undefined)?.initData);
  if (!u.ok) return reply.code(401).send({ ok: false, error: u.error });
  if (!gramEnabled()) return reply.code(400).send({ ok: false, error: 'Gram payments are not set up yet.' });
  const o = orders.get(id);
  // Only the customer who placed the order may fetch its payment request.
  if (!o || (o.customerRef.chatId ?? 0) !== u.user.id) return reply.code(404).send({ ok: false, error: 'Order not found' });
  if (o.payStatus === 'paid') return { ok: false, error: `${o.code} is already paid`, paid: true };
  if (o.status === 'cancelled') return { ok: false, error: `${o.code} was cancelled` };
  return { ok: true, code: o.code, total: o.totalFiat, currency: o.currency, pay: gramRequestFor(o.id) };
});

// TON Connect manifest (wallets fetch this; must be absolute URLs).
app.get('/app/tonconnect-manifest.json', async () => ({
  url: PUBLIC_URL,
  name: 'Khwan · Oshxona',
  iconUrl: `${PUBLIC_URL}/app/icon.png`,
}));

// ---- debug routes (DEBUG_TOKEN): pair without Telegram, inject test orders ----
const DEBUG_TOKEN = process.env.DEBUG_TOKEN;
if (DEBUG_TOKEN) {
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/debug/') && req.headers['x-debug-token'] !== DEBUG_TOKEN) reply.code(403).send({ ok: false });
  });
  app.post('/debug/pair', async (req) => {
    const { code, branchId } = (req.body ?? {}) as { code?: string; branchId?: string };
    return hub.claimPair(String(code ?? ''), 1, 'debug', branchId);
  });
  // Simulate the watcher seeing a payment (for testing glasses/staff without a wallet).
  app.post('/debug/paid', async (req) => {
    const { orderId } = (req.body ?? {}) as { orderId?: number };
    orders.markPaid(Number(orderId), 'debug');
    const o = orders.get(Number(orderId));
    return { ok: !!o, payStatus: o?.payStatus };
  });
  app.post('/debug/order', async (req) => {
    const b = (req.body ?? {}) as { branchId?: string; name?: string; cart?: { sku: string; qty: number }[]; payMode?: any };
    const o = orders.create({
      branchId: b.branchId ?? DEFAULT_BRANCH,
      channel: 'tg_miniapp',
      customerRef: {},
      customerName: b.name ?? 'Aziz',
      cart: b.cart ?? [
        { sku: 'plov', qty: 2 },
        { sku: 'samsa', qty: 1 },
        { sku: 'tea', qty: 2 },
      ],
      payMode: b.payMode ?? 'pickup_cash',
    });
    return { ok: true, id: o.id, code: o.code };
  });
}

if (existsSync(resolve('dist/app'))) await app.register(fastifyStatic, { root: resolve('dist/app'), prefix: '/app/' });
if (existsSync(resolve('dist/g2'))) await app.register(fastifyStatic, { root: resolve('dist/g2'), prefix: '/g2/', decorateReply: false });
app.get('/', async (_req, reply) => reply.redirect('/app/'));

await app.listen({ port: PORT, host: '0.0.0.0' });
console.log(`[khwan] mini app ${PUBLIC_URL}/app/  glasses ${PUBLIC_URL}/g2/`);
