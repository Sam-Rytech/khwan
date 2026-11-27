// Rule-based order reader for DMs (Telegram Business, WhatsApp): "2 plov and a green tea pls"
// → [{plov,2},{tea,1}]. No AI reads customer messages (keeps clear of Telegram's terms on AI
// use of platform data). If any word is left that is not a menu item, a quantity or filler,
// the result is NOT confident and the order becomes a "CHECK DM" ticket for a human.

import type { MenuEntry } from '../config/branches.js';

export interface MatchResult {
  items: { sku: string; qty: number }[];
  unknown: string[]; // words we could not place
  confident: boolean; // items found and nothing unexplained
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  // Uzbek (Latin): bir/bitta, ikki/ikkita, uch/uchta, to'rt/to'rtta, besh/beshta
  bir: 1, bitta: 1, ikki: 2, ikkita: 2, uch: 3, uchta: 3, tort: 4, tortta: 4, besh: 5, beshta: 5,
};

// Filler that carries no order meaning (English, a little Uzbek and Nigerian English).
const FILLER = new Set(
  (
    'and & plus with also more another extra va ham pls please plz kindly i id i\'d we want wants would like to order get have give me us can could ' +
    'the of for some my our need just x hi hello hey salom assalomu alaykum rahmat thanks thank you ty ' +
    'pickup pick up collect later now today asap soon at am pm min mins minutes in on make it that be will is ' +
    'portion portions plate plates cup cups glass glasses piece pieces pcs bowl bowls serving servings ' +
    'abeg sir ma bro oga dey o oh ok okay yes yeah'
  ).split(/\s+/),
);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/×/g, ' x ')
    .replace(/(\d+)\s*x\b/g, '$1 ') // "2x plov" → "2 plov"
    .replace(/\bx\s*(\d+)/g, ' x$1') // "plov x2" → "plov x2"
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const singular = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

export function matchMenu(text: string, menu: MenuEntry[]): MatchResult {
  const tokens = normalize(text).split(' ').filter(Boolean);
  // Aliases as token arrays, longest first so "green tea" beats "tea".
  const aliases = menu
    .flatMap((m) => m.aliases.map((a) => ({ sku: m.sku, words: normalize(a).split(' ') })))
    .sort((a, b) => b.words.length - a.words.length);

  const qty = new Map<string, number>();
  const unknown: string[] = [];
  let pendingQty: number | null = null;

  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i];
    // Quantity before an item: "2", "two", "ikkita"
    if (/^\d{1,2}$/.test(t)) {
      pendingQty = Number(t);
      i++;
      continue;
    }
    if (NUMBER_WORDS[t] !== undefined && !(t === 'a' && pendingQty !== null)) {
      pendingQty = NUMBER_WORDS[t];
      i++;
      continue;
    }
    const hit = aliases.find((a) => a.words.every((w, k) => tokens[i + k] !== undefined && singular(tokens[i + k]) === singular(w)));
    if (hit) {
      i += hit.words.length;
      // Quantity after an item: "plov x2"
      let q = pendingQty ?? 1;
      const after = tokens[i];
      if (after && /^x\d{1,2}$/.test(after)) {
        q = Number(after.slice(1));
        i++;
      }
      qty.set(hit.sku, (qty.get(hit.sku) ?? 0) + q);
      pendingQty = null;
      continue;
    }
    if (!FILLER.has(t)) unknown.push(t);
    i++;
  }

  const items = [...qty].filter(([, q]) => q > 0 && q <= 50).map(([sku, q]) => ({ sku, qty: q }));
  return { items, unknown, confident: items.length > 0 && unknown.length === 0 };
}
