// Gram (TON testnet) quote + payment request. Testnet coins have no value; the
// rate is a fixed DEMO rate, labelled as such in the UI.
//
// Money goes customer → shop wallet directly. Khwan never holds funds.
// Each order is matched by its comment "KHWAN-<orderId>" and the amount.

import { beginCell } from '@ton/core';
import type { Currency, PayRequest } from '../../../shared/protocol.js';

/** Demo rates: fiat per 1 Gram. A plate of plov ≈ 1 Gram. */
export const DEMO_RATE: Record<Currency, number> = { UZS: 45_000, NGN: 4_500 };
export const PAY_WINDOW_S = 600; // TON Connect validUntil

export function shopAddress(): string | null {
  return process.env.SHOP_TESTNET_ADDR?.trim() || null;
}

export function gramEnabled(): boolean {
  return !!shopAddress();
}

/** Fiat → nanoGram, rounded UP to 0.01 Gram so the shop is never short. */
export function quoteNano(totalFiat: number, currency: Currency): bigint {
  const centi = Math.ceil((totalFiat / DEMO_RATE[currency]) * 100 - 1e-9);
  return BigInt(Math.max(1, centi)) * 10_000_000n; // 0.01 Gram = 1e7 nano
}

export function formatGram(nano: bigint | string): string {
  const n = BigInt(nano);
  const whole = n / 1_000_000_000n;
  const frac = (n % 1_000_000_000n).toString().padStart(9, '0').slice(0, 2);
  return `${whole}.${frac} Gram`;
}

export const commentFor = (orderId: number) => `KHWAN-${orderId}`;

/** Text-comment payload as wallets expect it: 32-bit zero op + UTF-8 text, as base64 BOC. */
export function commentPayload(text: string): string {
  return beginCell().storeUint(0, 32).storeStringTail(text).endCell().toBoc().toString('base64');
}

export function payRequest(orderId: number, amountNano: bigint, address: string, now = Date.now()): PayRequest {
  const comment = commentFor(orderId);
  return {
    orderId,
    address,
    amountNano: amountNano.toString(),
    amountLabel: formatGram(amountNano),
    comment,
    payload: commentPayload(comment),
    validUntil: Math.floor(now / 1000) + PAY_WINDOW_S,
    network: '-3',
  };
}
