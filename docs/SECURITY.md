# Khwan security

Scope: what the server, the Mini App, the bot and the glasses app do to keep customers, the shop
and payments safe. Gram payments are on **TON testnet only**. Not legal advice.

## What we protect

| Asset | Why it matters |
|---|---|
| Orders | A fake or duplicated order wastes food; a lost one loses a customer |
| Payment state | Marking an order PAID wrongly hands over food for free |
| Customers' Telegram ids and first names | Personal data |
| Device tokens (paired glasses) and the staff group | They can move orders and mark them paid |
| The bot token | Whoever holds it can speak as the shop |

Khwan holds no money: payments go from the customer's wallet straight to the shop's wallet.

## Orders only come from real Telegram users

1. **Mini App checkout checks Telegram's signature.** The page sends Telegram's `initData`; the server
   recomputes its HMAC-SHA256 with a key derived from the bot token, compares it in constant time,
   and rejects data older than 24 hours. Only then does an order exist. The customer's id comes from
   the signed data, never from the request body.
2. **Prices come from the server.** The cart carries only item ids and quantities; unknown items and
   quantities outside 1 to 50 are rejected; the total is computed server-side.
3. **Typed and DM orders** come from Telegram's own updates, so the sender is whoever Telegram says.
4. **Rate limits** (`server/src/limits.ts`): 5 orders per Telegram user per 10 minutes, across the Mini
   App, typed orders and DMs; 60 API requests per client IP per minute; request bodies capped at 16 KB.
   Behind Fly the client IP is `fly-client-ip`, which Fly's proxy sets and the client cannot forge.
5. `DEV_FAKE_INITDATA` (accept unsigned checkouts for local testing) and `DEBUG_TOKEN` are
   development-only and are never set in production.

## Reading messages without guessing

- The text reader is **rule-based** (`server/src/parse/menuMatch.ts`). **No AI reads customer messages.**
- If any word cannot be explained as a menu item, a quantity or filler, the order becomes a
  **CHECK DM** ticket with the original text, for a person to confirm. It never guesses.
- Messages with no menu items (questions, greetings) create nothing; a person answers them.
- Telegram Business: the owner's own messages are ignored; replies go out only within Telegram's
  24-hour window and only if the owner granted reply rights.

## Payments (Gram, testnet)

| Threat | Decision |
|---|---|
| Customer pays the wrong amount | The amount is computed on the server from a fixed demo rate, rounded **up** to 0.01 Gram; the Mini App cannot choose it |
| Payment for another order counts | Matching needs the exact comment `KHWAN-<orderId>` **and** an amount at least the quote; underpayments are ignored (staff can still take cash) |
| One payment marks two orders | A transfer matches only the order named in its comment; marking paid is idempotent |
| Real money by mistake | TON Connect is called with network `-3` (testnet); wallets on mainnet refuse it |
| Someone else's payment page | `/api/pay/:id` checks the signed Telegram user owns the order, and refuses paid or cancelled orders |
| Custody | None. The shop address is receive-only; Khwan never holds keys or funds |
| Lagging data | The watcher reads transactions from the chain (TON Center v2) every 5 s; aborted and external messages are skipped |

**Accepted for the demo:** "paid" means the transaction is on chain as reported by TON Center; the
server trusts that public API.

## Moving orders

- **Glasses:** pairing uses a single-use 6-digit code valid 10 minutes, only while that glasses
  connection is open; at most 5 wrong codes per chat per 10 minutes. The device token is random (192 bits).
- **Double taps / two staff:** every move carries the status the sender saw (`expectStatus`); if it
  changed meanwhile, nothing happens.
- **Collected** is refused while an order is unpaid.
- **Staff group:** only a person who has paired glasses can claim a group with `/staffhere`, and only
  that branch's group can press an order's buttons.
- **Order numbers** restart daily but never reuse a number that is still open at the pass, so two
  tickets never share a number.

## Freshness

The glasses lock order actions when the server has been silent for 10 s, when a message is skipped,
or while resyncing after the app returns to the foreground.

## Privacy and retention

- Stored: the order (items, total, Telegram first name, chat id), paired devices, the staff group id,
  and Business connection ids. No email, phone number, address or payment details.
- Finished orders (collected or cancelled) are **deleted after 7 days**, checked hourly.
- The bot token is a host secret and is never logged; neither is `initData`.

## Abuse and availability

- Request bodies capped at 16 KB; per-IP and per-user limits above.
- `/debug/*` routes exist only when `DEBUG_TOKEN` is set and require it in the `x-debug-token` header.
- Errors return a short message, never a stack trace.
- One always-on machine with a persistent volume.

## Checklist with evidence

- [x] Forged, edited and expired `initData` rejected (`check-initdata.ts`: wrong token, edited user,
      expired, empty).
- [x] Order state machine, double taps, Collected-before-paid (`check-orders.ts`).
- [x] Staff buttons go through the same rules; only the order's group may press them (`check-staff.ts`).
- [x] Payment quote, comment payload, matching and parsing (`check-gram.ts`, incl. the real KHWAN-6
      testnet payment).
- [x] Real testnet payment marked PAID about 1 s after it landed on chain (live test, 26 Nov).
- [x] Unclear messages become CHECK DM tickets, questions create nothing (`check-match.ts`,
      `check-business.ts`, live test 27 Nov).
- [x] Rate limits and 7-day purge (`check-limits.ts`). 90 checks in total (`npm run check`).
- [ ] Telegram Business DMs live-tested (needs Telegram Premium on the owner account).
- [ ] Tested on G2 hardware (simulator only so far).
