// Khwan glasses app — the pass: one ticket at a time, tap = READY.

import type { ServerMsg, TicketView } from '../../shared/protocol';
import { exitApp, initBridge, isMirrorMode } from './g2/bridge';
import { Freshness } from './g2/freshness';
import { enableKeyboardMirror, onGesture } from './g2/input';
import { clearDeviceToken, getDeviceToken, pairingScreen, setDeviceToken } from './g2/pairing';
import { invalidate, render, setMirrorElement } from './g2/screen';
import { defaultWsUrl, Socket } from './g2/socket';
import { mountPhone, renderPhone } from './phone';
import { emptyScreen, messageScreen, ticketScreen } from './screens/ticket';

const APP = 'khwan';
const VERSION = '0.1.0';
const BOT = (import.meta.env.VITE_BOT_NAME as string | undefined) ?? '@KhwanKitchenBot';
const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined) || defaultWsUrl();

type Mode = 'connecting' | 'pairing' | 'queue';

let mode: Mode = 'connecting';
let pairCode = '';
let branchName = '';
let tickets: TicketView[] = [];
let selectedId: number | null = null; // selection survives queue updates
let flash: { text: string; until: number } | null = null;
const fresh = new Freshness();

function selectedIndex(): number {
  if (!tickets.length) return -1;
  const i = tickets.findIndex((t) => t.id === selectedId);
  return i >= 0 ? i : 0;
}

function select(i: number) {
  if (!tickets.length) return (selectedId = null);
  const n = ((i % tickets.length) + tickets.length) % tickets.length;
  selectedId = tickets[n].id;
}

function showFlash(text: string, ms = 2500) {
  flash = { text, until: Date.now() + ms };
  draw();
}

function draw() {
  renderPhone({ mode, online: socket.open, bot: BOT, code: pairCode, fresh: fresh.state, branchName, tickets, selectedId });
  const f = flash && flash.until > Date.now() ? flash.text : undefined;
  if (mode === 'pairing') return void render(pairingScreen({ app: 'Khwan', bot: BOT, code: pairCode }));
  if (mode !== 'queue') return void render(messageScreen('KHWAN', socket.open ? 'Syncing…' : 'Connecting to kitchen server…'));
  const i = selectedIndex();
  if (i < 0) return void render(emptyScreen(branchName, fresh, f));
  select(i);
  void render(ticketScreen({ t: tickets[i], idx: i, total: tickets.length, fresh, flash: f }));
}

const socket = new Socket({
  url: WS_URL,
  async onOpen() {
    fresh.startResync('reconnected');
    socket.send({ t: 'hello', deviceToken: (await getDeviceToken()) || undefined, app: APP, version: VERSION });
    draw();
  },
  onClose: draw,
  onMessage(m: ServerMsg) {
    switch (m.t) {
      case 'pair':
        mode = 'pairing';
        pairCode = m.code;
        break;
      case 'paired':
        void setDeviceToken(m.deviceToken);
        fresh.startResync('paired');
        socket.send({ t: 'sync' });
        break;
      case 'queue': {
        if (m.seq === 0) fresh.onSnapshot(0);
        else if (!fresh.onDelta(m.seq)) {
          socket.send({ t: 'sync' });
          break;
        }
        const wasEmpty = tickets.length === 0;
        const known = new Set(tickets.map((t) => t.id));
        tickets = m.tickets;
        branchName = m.branchName;
        mode = 'queue';
        if (wasEmpty && tickets.length) select(0);
        const fresh_ = tickets.filter((t) => !known.has(t.id));
        if (!wasEmpty && fresh_.length) showFlash(`NEW ${fresh_.map((t) => t.code).join(' ')} · ${tickets.length} open`);
        break;
      }
      case 'hb':
        if (!fresh.onDelta(m.seq)) socket.send({ t: 'sync' });
        else fresh.setFeed(m.feed.ok, m.feed.reason);
        break;
      case 'result':
        showFlash(m.message);
        break;
      case 'error':
        if (m.code === 'bad_token') void clearDeviceToken().then(() => socket.send({ t: 'hello', app: APP, version: VERSION }));
        break;
    }
    draw();
  },
});

onGesture((g) => {
  if (g.kind === 'double') return void exitApp();
  if (g.kind === 'foreground') {
    // The OS contextual menu also fires foreground events: rebuild the page, but only
    // lock (resync) if data actually stopped, so the menu choice that follows still works.
    invalidate();
    if (!socket.open || fresh.ageMs > 3_000) fresh.startResync('resumed');
    socket.ensureAlive();
    socket.send({ t: 'sync' });
    return draw();
  }
  if (mode !== 'queue') return;
  const i = selectedIndex();
  const t = tickets[i];
  switch (g.kind) {
    case 'up':
      select(i - 1);
      break;
    case 'down':
      select(i + 1);
      break;
    case 'tap':
      if (!t) break;
      if (fresh.locked) return showFlash(`LOCKED · ${fresh.reason}`);
      if (t.status === 'ready') select(i + 1); // ready ticket: tap moves on
      else socket.send({ t: 'advance', orderId: t.id, expectStatus: t.status });
      break;
    case 'menu':
      if (!t) break;
      if (fresh.locked) return showFlash(`LOCKED · ${fresh.reason}`);
      socket.send({ t: 'menu', orderId: t.id, itemID: g.itemID });
      break;
  }
  draw();
});

async function boot() {
  await initBridge();
  mountPhone(document.getElementById('phone'));
  if (isMirrorMode()) {
    document.getElementById('mirror-wrap')?.removeAttribute('hidden');
    setMirrorElement(document.getElementById('mirror'));
    enableKeyboardMirror();
  }
  draw();
  socket.connect();
  setInterval(() => mode === 'queue' && draw(), 1000);
}

void boot();
