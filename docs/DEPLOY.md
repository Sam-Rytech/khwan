# Deploying Khwan

The server runs on Fly.io: one always-on machine with a persistent volume for SQLite. It serves
the Telegram Mini App at `/app/`, the glasses app at `/g2/` and the glasses WebSocket at `/ws`.

Telegram only opens Mini Apps over **https**, so the server needs a public https address (Fly gives
one). Hosts that sleep or wipe their disk do not work: a sleeping server misses orders and payments.

## Before you start

- Node 22 and `flyctl` (`fly auth login`).
- A Telegram bot from @BotFather. For orders sent to the shop's own account (optional), turn on
  **Secretary Mode** in the bot's settings; the owner's account also needs Telegram Business, which
  requires Premium.
- For Gram payments: a **testnet** wallet for the shop (MyTonWallet: Settings, tap the version 5
  times, Developer Options, Testnet; Tonkeeper has a similar developer mode). Copy the receive
  address as shown (non-bounceable, starts with `0Q`).

## 1. Server on Fly.io

Run from the repo root; `fly.toml` builds the `Dockerfile`, sets `PORT`, `DB_PATH=/data/khwan.db`
and `PUBLIC_URL`, keeps one machine running and checks `/health`.

1. `fly apps create <name>` (and set `app` and `PUBLIC_URL = "https://<name>.fly.dev"` in `fly.toml`).
2. `fly volumes create <name>_data --region fra --size 1`, and match `source` under `[mounts]`.
   One volume, one machine: SQLite has one writer.
3. Secrets:

   | Secret | Value |
   |---|---|
   | `TELEGRAM_TOKEN` | from @BotFather |
   | `SHOP_TESTNET_ADDR` | the shop's testnet address (`0Q...`); leave unset to keep Gram off |
   | `TONCENTER_KEY` | optional TON Center API key for a higher rate limit |
   | `DEBUG_TOKEN` | optional: enables `/debug/pair` for pairing the simulator without Telegram |

   `fly secrets set TELEGRAM_TOKEN=... SHOP_TESTNET_ADDR=... --stage`

   **Never set `DEV_FAKE_INITDATA` in production**: it accepts unsigned checkouts.
4. `fly deploy --ha=false`. Fly builds the image remotely; no local Docker is needed.
5. Open `https://<name>.fly.dev/health` (`"server": "ok"`) and `https://<name>.fly.dev/app/` (the menu).

On start the bot sets its command list and points the chat's **Menu** button at `/app/`.

## 2. Staff and glasses

1. Create a Telegram group for the kitchen, add the bot, and send `/staffhere` in it. Only someone who
   has paired glasses can do this, so pair first.
2. **Glasses whitelist:** `app/app.json` lists `https://<name>.fly.dev` and `wss://<name>.fly.dev`.
   Change both when the name changes.
3. **Simulator:** `node node_modules/@evenrealities/evenhub-simulator/bin/index.js https://<name>.fly.dev/g2/`,
   then send `/pair <code>` to the bot.
4. **Installable package:** set `VITE_WS_URL=wss://<name>.fly.dev/ws` in `app/.env.ehpk`, then
   `npm run pack:ehpk` → `khwan.ehpk`.

## 3. Telegram

- One running server per bot token: leave `TELEGRAM_TOKEN` empty on your own machine while the
  deployed server uses it, or the two compete for updates.
- Business updates (`business_connection`, `business_message`) are requested by the bot on start.
  The owner connects the bot in Telegram: Settings, Telegram Business, Chatbots, then allows replies.

## 4. Checks after deploy

- `/app/` loads inside Telegram from the bot's Menu button; an order appears on the glasses within
  a second and in the staff group.
- Pressing Ready (glasses or staff group) sends the customer "Order #N is ready".
- Typing `2 plov and a green tea` to the bot creates an order; `what time do you close?` does not.
- With `SHOP_TESTNET_ADDR` set: a Pay-now-with-Gram order paid from a testnet wallet shows
  `PAID · Gram` within about 10 s.
- `npm run check` passes locally (90 checks).
- The checklist in `docs/SECURITY.md`.
