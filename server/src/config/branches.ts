// Branches: "Oshxona" plov house in Tashkent (Telegram customers, UZS) and a
// Lagos branch (WhatsApp customers, NGN). Prices are demo prices.

import type { Channel, Currency } from '../../../shared/protocol.js';

export interface MenuEntry {
  sku: string;
  name: string; // shown on glasses + receipts, keep short
  price: number; // in branch currency
  aliases: string[]; // for the rule-based DM matcher (R3/R4)
}

export interface Branch {
  id: string;
  name: string;
  city: string;
  currency: Currency;
  tz: string; // for times in staff messages
  channels: Channel[];
  menu: MenuEntry[];
}

export const BRANCHES: Record<string, Branch> = {
  tashkent: {
    id: 'tashkent',
    name: 'Oshxona',
    city: 'Tashkent',
    currency: 'UZS',
    tz: 'Asia/Tashkent',
    channels: ['tg_miniapp', 'tg_business'],
    menu: [
      { sku: 'plov', name: 'Plov', price: 45_000, aliases: ['plov', 'osh', 'pilaf'] },
      { sku: 'samsa', name: 'Samsa', price: 12_000, aliases: ['samsa', 'somsa', 'samosa'] },
      { sku: 'lagman', name: 'Lagman', price: 38_000, aliases: ['lagman', 'laghman', 'noodles'] },
      { sku: 'shashlik', name: 'Shashlik', price: 30_000, aliases: ['shashlik', 'kebab', 'skewer'] },
      { sku: 'achichuk', name: 'Achichuk', price: 15_000, aliases: ['achichuk', 'salad'] },
      { sku: 'non', name: 'Non', price: 5_000, aliases: ['non', 'nan', 'bread'] },
      { sku: 'tea', name: 'Green tea', price: 8_000, aliases: ['tea', 'green tea', 'choy', 'chai'] },
    ],
  },
  lagos: {
    id: 'lagos',
    name: 'Oshxona Lagos',
    city: 'Lagos',
    currency: 'NGN',
    tz: 'Africa/Lagos',
    channels: ['whatsapp'],
    menu: [
      { sku: 'plov', name: 'Plov', price: 4_500, aliases: ['plov', 'pilaf'] },
      { sku: 'jollof', name: 'Jollof rice', price: 3_500, aliases: ['jollof', 'jollof rice', 'rice'] },
      { sku: 'suya', name: 'Suya', price: 2_500, aliases: ['suya'] },
      { sku: 'puff', name: 'Puff-puff', price: 1_000, aliases: ['puff puff', 'puff-puff', 'puffpuff'] },
      { sku: 'samsa', name: 'Samsa', price: 1_500, aliases: ['samsa', 'samosa'] },
      { sku: 'chapman', name: 'Chapman', price: 1_500, aliases: ['chapman', 'drink'] },
    ],
  },
};

export const DEFAULT_BRANCH = 'tashkent';

export function branch(id: string): Branch {
  const b = BRANCHES[id];
  if (!b) throw new Error(`unknown branch ${id}`);
  return b;
}

export function formatMoney(n: number, c: Currency): string {
  return `${Math.round(n).toLocaleString('en-US')} ${c}`;
}
