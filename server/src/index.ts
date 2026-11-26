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

const PORT = Number(process.env.PORT ?? 8090);
const TOKEN = process.env.TELEGRAM_TOKEN ?? '';
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://localhost:${PORT}`;
const DEV_FAKE = process.env.DEV_FAKE_INITDATA === '1';

const orders = new Orders();
const hub = new Hub(orders);
if (TOKEN) startBot(TOKEN, hub, orders, PUBLIC_URL);
else console.warn('[telegram] TELEGRAM_TOKEN not set; pair via POST /debug/pair');

const app = Fastify({ logger: { level: 'warn' } });
await app.register(fastifyWebsocket);

app.get('/ws', { websocket: true }, (socket) => hub.attach(socket));
app.get('/health', async () => ({ server: 'ok' }));

// Menu for the Mini App (public).
app.get('/api/menu/:branchId', async (req, reply) => {
  const { branchId } = req.params as { branchId: string };
  const b = BRANCHES[branchId];
  if (!b) return reply.code(404).send({ error: 'unknown branch' });
  return { id: b.id, name: b.name, city: b.city, currency: b.currency, menu: b.menu.map(({ sku, name, price }) => ({ sku, name, price })) };
});

// Checkout: initData is validated before any order exists.
app.post('/api/order', async (req, reply): Promise<CheckoutResponse> => {
  const body = (req.body ?? {}) as Partial<CheckoutRequest>;
  let user: { id: number; first_name: string } | null = null;
  if (TOKEN && body.initData) {
    const v = validateInitData(body.initData, TOKEN);
    if (!v.ok) {
      reply.code(401);
      return { ok: false, error: `Telegram check failed: ${v.reason}` };
    }
    user = v.user;
  } else if (DEV_FAKE) {
    user = { id: 0, first_name: 'Browser test' };
  } else {
    reply.code(401);
    return { ok: false, error: 'Open this menu from Telegram.' };
  }
  const payMode = body.payMode ?? 'pickup_cash';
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
    });
    return { ok: true, code: o.code, orderId: o.id, total: o.totalFiat, currency: o.currency };
  } catch (e) {
    reply.code(400);
    return { ok: false, error: (e as Error).message };
  }
});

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
