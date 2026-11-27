// Khwan glasses ⇄ server protocol (JSON over WebSocket). Types only.

// tg_miniapp: Mini App · tg_chat: typed to the bot · tg_business: DM to the shop's own account (Premium) · whatsapp: Lagos
export type Channel = 'tg_miniapp' | 'tg_chat' | 'tg_business' | 'whatsapp';
export type PayMode = 'prepay_gram' | 'pickup_cash' | 'pickup_gram';
export type PayStatus = 'unpaid' | 'pending' | 'paid';
export type OrderStatus = 'new' | 'ready' | 'collected' | 'problem' | 'cancelled';
export type Currency = 'UZS' | 'NGN';

export interface TicketView {
  id: number;
  code: string; // "#14"
  branchId: string;
  branchName: string;
  channel: Channel;
  customerName: string;
  items: { name: string; qty: number }[];
  totalFiat: number;
  currency: Currency;
  payMode: PayMode;
  payStatus: PayStatus;
  status: OrderStatus;
  note: string; // e.g. "Out of stock: Samsa", "+10 min", "CHECK DM"
  createdAt: number;
  readyAt: number;
}

/** Glasses contextual menu itemIDs (≤10 items, ≤32-byte labels). */
export const TICKET_MENU = {
  outOfStock: 1,
  delay10: 2,
  paidCash: 3,
  collected: 4,
  cancel: 5,
} as const;

// ---- server → client ----
export type ServerMsg =
  | { t: 'pair'; code: string; expiresAt: number }
  | { t: 'paired'; deviceToken: string; label: string }
  | { t: 'queue'; seq: number; serverTs: number; branch: string; branchName: string; tickets: TicketView[] }
  | { t: 'hb'; seq: number; serverTs: number; feed: { ok: boolean; reason: string } }
  | { t: 'result'; ok: boolean; message: string }
  | { t: 'error'; code: string; message: string };

// ---- client → server ----
export type ClientMsg =
  | { t: 'hello'; deviceToken?: string; app: string; version: string }
  | { t: 'sync' }
  | { t: 'advance'; orderId: number; expectStatus: OrderStatus }
  | { t: 'menu'; orderId: number; itemID: number };

// ---- Mini App HTTP ----
export interface CheckoutRequest {
  initData: string;
  branchId: string;
  cart: { sku: string; qty: number }[];
  payMode: PayMode;
}
export interface CheckoutResponse {
  ok: boolean;
  code?: string;
  orderId?: number;
  total?: number;
  currency?: Currency;
  pay?: PayRequest; // present for prepay_gram
  error?: string;
}

/** Everything the Mini App needs for a TON Connect transfer (testnet). */
export interface PayRequest {
  orderId: number;
  address: string; // shop wallet (testnet)
  amountNano: string;
  amountLabel: string; // "1.34 Gram"
  comment: string; // "KHWAN-<orderId>": how the watcher matches the payment
  payload: string; // base64 BOC of the text comment
  validUntil: number; // unix seconds
  network: '-3'; // testnet only
}
