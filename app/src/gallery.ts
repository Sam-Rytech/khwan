// Dev-only screen gallery: every Khwan glasses screen with fixture data, rendered by
// the real toolkit in the simulator. Tap / swipe down = next, swipe up = previous.
// Open with:  npx vite -c vite.g2.config.ts --port 5174  →  simulator http://localhost:5174/g2/gallery.html
// Used for the layout pass and demo-video stills. Not shipped in builds.

import type { TicketView } from '../../shared/protocol';
import { initBridge, isMirrorMode } from './g2/bridge';
import { Freshness } from './g2/freshness';
import { enableKeyboardMirror, onGesture } from './g2/input';
import { pairingScreen } from './g2/pairing';
import { render, setMirrorElement, type Screen } from './g2/screen';
import { emptyScreen, ticketScreen } from './screens/ticket';

const min = 60_000;
const t = (o: Partial<TicketView> = {}): TicketView => ({
  id: 14, code: '#14', branchId: 'tashkent', branchName: 'Oshxona', channel: 'tg_miniapp', customerName: 'Aziz',
  items: [{ name: 'Plov', qty: 2 }, { name: 'Samsa', qty: 1 }, { name: 'Green tea', qty: 2 }],
  totalFiat: 118_000, currency: 'UZS', payMode: 'pickup_cash', payStatus: 'unpaid', status: 'new', note: '',
  createdAt: Date.now() - 6 * min, readyAt: 0, ...o,
});
function live(): Freshness {
  const f = new Freshness();
  f.onSnapshot(0);
  return f;
}
function stale(): Freshness {
  const f = live();
  f.setFeed(false, 'server silent 12s');
  return f;
}
const tk = (o: Partial<TicketView>, idx = 0, total = 3, flash?: string, f = live()) => ticketScreen({ t: t(o), idx, total, fresh: f, flash });

const fixtures: [string, () => Screen][] = [
  ['01 new · cash at pickup · 1 of 3', () => tk({})],
  ['02 long order (8 items)', () => tk({ items: [{ name: 'Plov', qty: 4 }, { name: 'Samsa', qty: 6 }, { name: 'Lagman', qty: 2 }, { name: 'Shashlik', qty: 8 }, { name: 'Achichuk', qty: 2 }, { name: 'Non', qty: 4 }, { name: 'Green tea', qty: 6 }, { name: 'Samsa', qty: 1 }], totalFiat: 742_000 }, 0, 12)],
  ['03 TG CHAT · CHECK DM note', () => tk({ channel: 'tg_chat', customerName: 'Sam', items: [{ name: 'Plov', qty: 2 }], totalFiat: 90_000, note: 'CHECK DM: "2 plov and a pizza"' })],
  ['04 Gram prepay · waiting', () => tk({ payMode: 'prepay_gram', payStatus: 'pending' })],
  ['05 Gram prepay · PAID', () => tk({ payMode: 'prepay_gram', payStatus: 'paid' })],
  ['06 Gram at pickup · unpaid', () => tk({ payMode: 'pickup_gram' })],
  ['07 READY · unpaid', () => tk({ status: 'ready', readyAt: Date.now() - min })],
  ['08 READY · paid cash', () => tk({ status: 'ready', payStatus: 'paid', readyAt: Date.now() - min })],
  ['09 PROBLEM · out of stock', () => tk({ status: 'problem', note: 'Out of stock: customer told' })],
  ['10 +10 min delay note', () => tk({ note: '+10 min (told 19:05)' })],
  ['11 Lagos · WhatsApp · NGN · long name', () => tk({ code: '#128', branchId: 'lagos', branchName: 'Oshxona Lagos', channel: 'whatsapp', customerName: 'Oluwaseun Adebayo-Williams', items: [{ name: 'Jollof rice', qty: 2 }, { name: 'Suya', qty: 1 }, { name: 'Puff-puff', qty: 4 }], totalFiat: 13_500, currency: 'NGN' }, 11, 12)],
  ['12 READY + long branch + big queue', () => tk({ code: '#128', status: 'ready', branchName: 'Oshxona Lagos', readyAt: Date.now() - min }, 11, 12)],
  ['13 TG DM (Business)', () => tk({ channel: 'tg_business', customerName: 'Dilnoza' })],
  ['14 stale → locked', () => tk({}, 0, 3, undefined, stale())],
  ['15 flash: new order arrived', () => tk({}, 0, 4, 'NEW #15 · 4 open')],
  ['16 flash: result message', () => tk({ status: 'ready' }, 0, 3, '#14 UNPAID: mark Paid cash first')],
  ['17b long order + long CHECK note', () => tk({ channel: 'tg_chat', customerName: 'Sam', note: 'CHECK DM: "4 plov 6 samsa 2 lagman 8 shashlik and that new dish from instagram…"', items: [{ name: 'Plov', qty: 4 }, { name: 'Samsa', qty: 6 }, { name: 'Lagman', qty: 2 }, { name: 'Shashlik', qty: 8 }, { name: 'Achichuk', qty: 2 }, { name: 'Non', qty: 4 }, { name: 'Green tea', qty: 6 }] })],
  ['17 empty queue', () => emptyScreen('Oshxona', live())],
  ['18 pairing', () => pairingScreen({ app: 'Khwan', bot: '@KhwanKitchenBot', code: '824826' })],
];

let i = 0;
function show() {
  const [name, make] = fixtures[i];
  console.log(`[gallery] ${name}`);
  void render(make());
}

onGesture((g) => {
  if (g.kind === 'tap' || g.kind === 'down') i = (i + 1) % fixtures.length;
  else if (g.kind === 'up') i = (i - 1 + fixtures.length) % fixtures.length;
  else return;
  show();
});

void initBridge().then(() => {
  if (isMirrorMode()) {
    setMirrorElement(document.getElementById('mirror'));
    enableKeyboardMirror();
  }
  show();
});
