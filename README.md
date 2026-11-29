# Khwan

> *Khwan* (Middle Persian *xwān*, "tray, table") is the root of *dastarkhan*, the shared food spread of Central Asia.

**A Telegram-first order rail for small kitchens.** Customers order inside Telegram and can pay with Gram; the person at the pass sees one ticket at a time on **Even Realities G2** and moves it with a tap; customers are told automatically.

Built during the hackathon on DoraHacks (23–29 Nov 2026); first commit 26 Nov 2026, no pre-hackathon code. Tracks: **Messaging & News** (Telegram bot, Mini App, chat orders) + **Crypto & DeFi** (Gram via TON Connect, **testnet**).

Independent project, not affiliated with Telegram, TON or Even Realities. Gram payments run on testnet; testnet coins have no value.

Website: https://khwan-kitchen.vercel.app · [Demo video](https://youtu.be/QOXFAj79txQ) · Bot: [@KhwanKitchenBot](https://t.me/KhwanKitchenBot) · Mini App: https://khwan.fly.dev/app/

---

## The problem

In a small kitchen the "order system" is a phone propped against the wall: Telegram messages, a few calls, a paper slip. The cook at the pass has greasy hands and no time to scroll. Orders get missed, customers ask "is it ready?" three times, and nobody knows which pickup orders are still unpaid.

In Central Asia (and much of the world) customers already live in Telegram. They shouldn't need another app, and the kitchen shouldn't need a till.

## Who it's for

Small kitchens and takeaways that already take orders on Telegram. The demo is **"Oshxona", a plov house in Tashkent** (UZS), with a **Lagos branch** (NGN menu and queue ready; WhatsApp intake for WhatsApp-first markets is the next step, not built yet).

## What it does

**Customers, inside Telegram**
- **Mini App menu**: tap, add dishes, choose how to pay, done. The server checks Telegram's signature (`initData`) before any order exists.
- **Or just type it** to the bot: *"2 plov and a green tea pls"*. A rule-based reader turns it into an order; anything it can't fully read becomes a **CHECK DM** ticket for a human instead of a guess. Questions ("what time do you close?") are left to people.
- **Three ways to pay**: cash at pickup · Gram at pickup (a **Pay now** button arrives with the "ready" message) · **pay now with Gram** via TON Connect. Money goes **straight from the customer's wallet to the shop's wallet**; Khwan never holds funds.
- Automatic messages: received → ready → paid, plus "out of stock", "+10 min", cancelled.

**At the pass: one ticket at a time on the glasses**
```
#14  OSHXONA   1/3                      ● LIVE 0s
2× Plov · 1× Samsa · 2× Green tea
TELEGRAM · Aziz · 6 min ago

UNPAID · COLLECT 118,000 UZS
Tap = READY          Hold = options
```
- **Tap** = READY (the customer is told). **Swipe** = next ticket. **Hold** = *Out of stock · +10 min · Paid cash · Collected · Cancel*.
- Payment state at a glance: `UNPAID · COLLECT …`, `WAITING FOR GRAM`, `PAID · Gram`, `PAID · cash`. **Collected is blocked until paid.**
- Freshness badge; stale data locks the ticket actions.

**Staff group**
Each order is **one Telegram message, edited** as it moves (no spam), with buttons that run the same order engine as the glasses. `/staffhere` claims a group (only staff who paired glasses can).

## How it works

```
Customer (Telegram)                    Shop wallet (TON testnet)
 ├─ Mini App (/app/)  ─┐                    ▲  transfer with comment KHWAN-<id>
 ├─ types to the bot ──┤                    │  (TON Connect, customer → shop directly)
 └─ Business DMs* ─────┤
                       ▼
Khwan server on Fly.io (Node 22 · Fastify · ws · SQLite · grammY)
  ├─ Order engine: one queue per branch, state machine, expectStatus against double taps
  ├─ Notifier: replies on the channel the order came from
  ├─ Staff-group mirror (one edited message per order)
  ├─ TON watcher: reads the shop wallet from the chain every 5 s → PAID
  └─ /g2/ glasses app · wss /ws
                       ▼
Even G2 at the pass (Even app WebView, Even Hub SDK 0.0.16)
```
\* **Telegram Business DMs** (orders sent to the shop's own account) are built and checked, but Telegram Business needs **Premium** on the owner's account, so they're not live-tested. Typing to the bot covers the same need for free.

- **Gram is testnet only**, at a fixed, labelled **demo rate** (1 Gram = 45,000 UZS), rounded up to 0.01 Gram. TON Connect is forced to network `-3`.
- **Payment matching:** comment `KHWAN-<orderId>` and amount ≥ quote. The watcher reads TON Center **v2** (direct from the chain); the v3 index lagged minutes on testnet during our tests.
- **Order numbers** restart daily like a paper roll, but never reuse a number that's still open at the pass.

## Built and tested

- 90 automated checks (`npm run check`): `initData` signatures, the order state machine, the staff mirror, Gram quotes / payloads / matching, the text reader (English, some Uzbek and Nigerian English), DM handling, rate limits and the 7-day purge.
- Live: Mini App order from Telegram → glasses in ~1 s → READY → customer messages; staff group Ready / Paid cash / Collected; a **real testnet payment** from MyTonWallet → `PAID · Gram` on the glasses **~1 s** after it landed on chain; typed orders, CHECK DM tickets and ignored questions.
- **Tested in the official Even Hub simulator (0.9.5); not yet on G2 hardware.** Installable package: `npm run pack:ehpk` (bakes in the server address).
- A dev-only screen gallery (`app/gallery.html`) renders every ticket state in the simulator; it was used for the layout pass.

## Run it yourself

Requires **Node 22** and a Telegram bot token.

```bash
npm install
cp .env.example .env        # TELEGRAM_TOKEN; SHOP_TESTNET_ADDR turns Gram on
npm run build && npm start  # Mini App: /app/ · glasses: /g2/ · ws: /ws
npm run check               # 90 checks
```
- Telegram only opens Mini Apps over **https**: deploy (`fly deploy`, see `fly.toml`) or use a tunnel, and set `PUBLIC_URL`.
- Glasses: `node node_modules/@evenrealities/evenhub-simulator/bin/index.js http://localhost:8090/g2/`, then send `/pair <code>` to the bot; `/staffhere` in your staff group.
- Gram: a testnet wallet (MyTonWallet or Tonkeeper in developer mode). Use the shop address as shown (non-bounceable, `0Q…`).
- `DEV_FAKE_INITDATA=1` / `DEBUG_TOKEN` are for local development only. **Never set them in production.**
- `WA_*` variables are reserved for the WhatsApp Lagos branch (not built yet).

## What existed before 23 Nov

**Nothing.** All code was written during the hackathon (23–29 Nov 2026). The `app/src/g2/` toolkit was written that week for the sibling project, [Horoi](https://github.com/Sam-Rytech/horoi), and copied here. Third-party: Even Hub SDK, Fastify, ws, grammY, TON Connect UI, @ton/core, Vite, TypeScript.

**AI-assisted coding:** built with Claude Code (Anthropic) as a pair programmer. The author set the plan, chose the markets and payment options, and tested the flows in Telegram, with a real testnet wallet and in the simulator.

## Privacy & terms

- Order text is stored only to fulfil the order; finished orders are deleted after 7 days.
- **No AI reads customer messages**: the order reader is rule-based, which keeps clear of Telegram's terms on AI use of platform data.
- Payments are non-custodial and **testnet only**; testnet coins have no value.

## More

- [`docs/SECURITY.md`](docs/SECURITY.md): what is protected, the threats and the decisions, with a checklist.
- [`docs/DEPLOY.md`](docs/DEPLOY.md): Fly.io, secrets, staff group, glasses package, checks after deploy.
- Licence: MIT, see [`LICENSE`](LICENSE).

## Feature requests

1. **Telegram Business chatbots without Premium**, or a cheaper tier for small food businesses. The best ordering channel (the shop's own DMs) is behind a subscription.
2. **TON Connect UI: never block on session restore.** `connectionRestored` waits on every bridge; if one is unreachable on the user's network the payment screen hangs. A timeout or "best effort" option would help.
3. **TON Center: index lag on testnet.** v3 missed a confirmed payment for minutes; a push/webhook for "incoming transfer with comment X" would make payment-at-the-counter reliable.
4. **Even Hub: contextual-menu lifecycle.** Opening the long-press menu fires foreground events and can drop page containers; a dedicated event and stable containers would help. (Also: `CLICK_EVENT` arrives as `undefined`.)
5. **Even Hub simulator:** let the automation API select contextual-menu items, and keep local storage across launches.
