# Khwan

> *Khwan* (Middle Persian *xwān*, "tray, table") is the root of *dastarkhan*, the shared food spread of Central Asia.

A Telegram-first order rail for small kitchens. Customers order inside Telegram; the person at the pass sees one ticket at a time on **Even Realities G2** glasses and moves it with a tap; customers are told automatically.

**Status:** work in progress for the hackathon (core loop working). Gram (TON testnet) payments, Telegram Business DMs and a WhatsApp branch are next. Full write-up, demo video and setup guide to follow.

## What works today
- Telegram Mini App menu (`/app/`): cart, pay at pickup, checkout. The server validates Telegram `initData` before any order exists.
- Glasses app (`/g2/`): one ticket at a time, oldest first. Tap = READY, swipe = move through the queue, long-press = Out of stock / +10 min / Paid cash / Collected / Cancel.
- The bot messages the customer when the order is received and when it is ready.
- Pay-at-pickup states (`UNPAID · COLLECT 85,000 UZS`); "Collected" is blocked until paid.
- Demo setting: "Oshxona", a plov house in Tashkent (UZS), plus a Lagos branch (NGN).

## Layout
- `app/`: glasses app (Vite + TypeScript, Even Hub SDK 0.0.16). `app/src/g2/` is the G2 toolkit shared with Horoi.
- `miniapp/`: Telegram Mini App.
- `server/`: Fastify + WebSocket + SQLite + grammY bot, deployed on Fly.io.
- `shared/`: protocol types. `scripts/`: order state machine and initData checks.

## Run locally
```bash
npm install
cp .env.example .env   # Telegram bot token
npm run build && npm start
npm run check
```

## Built during the hackathon
All code in this repo was written during the hackathon (from 23 Nov 2026). The `app/src/g2/` toolkit was written for the sibling project, Horoi, in the same week and copied here. Built with AI-assisted coding (Claude Code).

## Privacy
Order text is stored only to fulfil the order. No AI reads customer messages. Payments (when added) are non-custodial and testnet only.
