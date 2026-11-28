// Khwan Mini App: menu → cart → pay mode → checkout.
//   Pay at pickup, cash      → order goes straight to the pass.
//   Pay at pickup, Gram      → "Pay now" arrives with the "ready" message (or pay cash).
//   Pay now with Gram        → TON Connect transfer right after checkout (testnet only).
// ?pay=<orderId> opens the payment page for an existing order (the bot's "Pay now" button).
// initData goes to the server, which validates it before creating or revealing anything.

import type { TonConnectUI } from '@tonconnect/ui';
import type { CheckoutRequest, CheckoutResponse, PayMode, PayRequest } from '../../shared/protocol';

interface TgWebApp {
  initData: string;
  ready(): void;
  expand(): void;
  close(): void;
  HapticFeedback?: { impactOccurred(s: string): void; notificationOccurred(s: string): void };
  MainButton: {
    setText(t: string): void;
    show(): void;
    hide(): void;
    enable(): void;
    disable(): void;
    showProgress(leaveActive?: boolean): void;
    hideProgress(): void;
    setParams?(p: { color?: string; text_color?: string }): void;
    onClick(fn: () => void): void;
    offClick(fn: () => void): void;
  };
}

const tg: TgWebApp | undefined = (window as any).Telegram?.WebApp;
const inTelegram = !!tg?.initData;
const params = new URLSearchParams(location.search);
const BRANCH = params.get('branch') ?? 'tashkent';
const PAY_ORDER = Number(params.get('pay')) || 0;

interface MenuView {
  id: string;
  name: string;
  city: string;
  currency: string;
  menu: { sku: string; name: string; price: number; desc?: string }[];
  gram: { enabled: boolean; rate: number };
}

let menu: MenuView;
const cart = new Map<string, number>();
let payMode: PayMode = 'pickup_cash';
let busy = false;
let mainAction: () => void = () => {};

const root = document.getElementById('root')!;
const fallback = document.getElementById('fallback') as HTMLButtonElement;

const fmt = (n: number, cur = menu?.currency ?? '') => `${Math.round(n).toLocaleString('en-US')} ${cur}`;
const total = () => menu.menu.reduce((a, m) => a + (cart.get(m.sku) ?? 0) * m.price, 0);
const count = () => [...cart.values()].reduce((a, b) => a + b, 0);
const gramOf = (fiat: number) => (Math.ceil((fiat / menu.gram.rate) * 100 - 1e-9) / 100).toFixed(2);

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ---------------- TON Connect (testnet) ----------------
//
// Phones only let a page open another app from a direct tap, and Telegram needs
// twaReturnUrl so the wallet can hand control back. So payment is explicit taps:
// [Connect wallet] → wallet app → back → [Pay 1.00 Gram] → wallet app → back.

const BOT_USERNAME = (import.meta.env.VITE_BOT_USERNAME as string | undefined) ?? 'KhwanKitchenBot';
const TESTNET = '-3' as const; // CHAIN.TESTNET
const PAY_TIMEOUT_MS = 3 * 60_000;

// Loaded on first Gram use only: keeps the menu fast for cash orders.
let ton: TonConnectUI | null = null;
async function tonUI(): Promise<TonConnectUI> {
  if (!ton) {
    const { TonConnectUI } = await import('@tonconnect/ui');
    ton = new TonConnectUI({
      manifestUrl: `${location.origin}/app/tonconnect-manifest.json`,
      actionsConfiguration: { twaReturnUrl: `https://t.me/${BOT_USERNAME}`, returnStrategy: 'back' },
    });
  }
  return ton;
}

function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** Send the transfer (wallet must already be connected). Money goes customer → shop directly. */
async function payGram(ui: TonConnectUI, p: PayRequest): Promise<{ ok: boolean; error?: string }> {
  try {
    await Promise.race([
      ui.sendTransaction({
        validUntil: p.validUntil,
        network: TESTNET as any,
        messages: [{ address: p.address, amount: p.amountNano, payload: p.payload }],
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), PAY_TIMEOUT_MS)),
    ]);
    return { ok: true };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (msg === 'timeout') return { ok: false, error: 'No answer from the wallet. Open your wallet app, then try again.' };
    if (/reject|declin|cancel/i.test(msg)) return { ok: false, error: 'Payment cancelled in the wallet.' };
    if (/network|chain/i.test(msg)) return { ok: false, error: 'Switch your wallet to TESTNET and try again.' };
    return { ok: false, error: msg.slice(0, 160) };
  }
}

// ---------------- main button ----------------

function setButton(label: string | null, enabled = true) {
  if (inTelegram) {
    if (!label) return tg!.MainButton.hide();
    tg!.MainButton.setText(label);
    enabled && !busy ? tg!.MainButton.enable() : tg!.MainButton.disable();
    tg!.MainButton.show();
  } else {
    fallback.style.display = label ? 'block' : 'none';
    fallback.textContent = label ?? '';
    fallback.disabled = !enabled || busy;
  }
}

function setBusy(b: boolean) {
  busy = b;
  if (inTelegram) (b ? tg!.MainButton.showProgress(false) : tg!.MainButton.hideProgress());
}

// ---------------- menu screen ----------------

function payOption(value: PayMode, title: string, sub: string, off: boolean) {
  const on = payMode === value && !off;
  return `<label class="${off ? 'off' : ''}${on ? ' on' : ''}"><input type="radio" name="pay" value="${value}" ${payMode === value ? 'checked' : ''} ${off ? 'disabled' : ''}/>
    <span><b>${title}</b><small>${sub}</small></span></label>`;
}

function renderMenu(error = '') {
  const g = menu.gram;
  const gramSub = (s: string) => (g.enabled ? s : 'Not set up yet.');
  const n = count();
  const lines = menu.menu
    .filter((m) => cart.get(m.sku))
    .map((m) => `<li><span>${cart.get(m.sku)}× ${esc(m.name)}</span><span>${fmt(cart.get(m.sku)! * m.price)}</span></li>`)
    .join('');
  const gramLine = payMode !== 'pickup_cash' && g.enabled && n ? `<div class="gram">≈ ${gramOf(total())} Gram · testnet, demo rate</div>` : '';
  root.innerHTML = `
    <header>
      <p class="eyebrow">Order ahead · pick up at the counter</p>
      <h1 class="board">${esc(menu.name)}</h1>
      <p class="sub">${esc(menu.city)} · we message you here when it’s ready</p>
    </header>
    <ul class="menu">
      ${menu.menu
        .map((m) => {
          const q = cart.get(m.sku) ?? 0;
          return `<li class="item${q ? ' in' : ''}">
            <div class="info"><div class="name">${esc(m.name)}</div>${m.desc ? `<div class="desc">${esc(m.desc)}</div>` : ''}<div class="price">${fmt(m.price)}</div></div>
            <div class="stepper">
              ${q ? `<button data-sku="${m.sku}" data-d="-1" aria-label="Remove one ${esc(m.name)}">−</button><span class="qty" aria-label="${q} in order">${q}</span>` : ''}
              <button class="add" data-sku="${m.sku}" data-d="1" aria-label="Add ${esc(m.name)}">+</button>
            </div>
          </li>`;
        })
        .join('')}
    </ul>
    <h2 class="board">Your order</h2>
    <div class="summary">
      ${n ? `<ul>${lines}</ul><div class="tot"><span>Total</span><span>${fmt(total())}</span></div>${gramLine}` : '<p class="empty">Tap + to add dishes.</p>'}
    </div>
    <h2 class="board">How to pay</h2>
    <div class="pay">
      ${payOption('pickup_cash', 'Cash at pickup', 'Pay at the counter when you collect.', false)}
      ${payOption('pickup_gram', 'Gram at pickup', gramSub('A “Pay now” button comes with the “ready” message. Cash works too.'), !g.enabled)}
      ${payOption('prepay_gram', 'Pay now with Gram', gramSub('Pay from your wallet now; the kitchen sees PAID.'), !g.enabled)}
      ${
        payMode !== 'pickup_cash' && g.enabled
          ? `<p class="hintbox"><b>Needs a TON wallet on testnet.</b> Tonkeeper or MyTonWallet, with testnet switched on. No wallet? Choose cash: it reaches the same kitchen.</p>`
          : ''
      }
      ${g.enabled ? `<p class="note">Gram on TON testnet · demo rate 1 Gram = ${fmt(g.rate)}. Testnet coins have no value.</p>` : ''}
    </div>
    <div class="err" role="alert">${esc(error)}</div>`;
  mainAction = checkout;
  setButton(n ? `${payMode === 'prepay_gram' ? 'Order & pay' : 'Place order'} · ${n} item${n > 1 ? 's' : ''} · ${fmt(total())}` : null, n > 0);
}

root.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button[data-sku]') as HTMLButtonElement | null;
  if (!b || busy) return;
  const sku = b.dataset.sku!;
  const q = Math.max(0, Math.min(20, (cart.get(sku) ?? 0) + Number(b.dataset.d)));
  if (q) cart.set(sku, q);
  else cart.delete(sku);
  tg?.HapticFeedback?.impactOccurred('light');
  renderMenu();
});

root.addEventListener('change', (e) => {
  const r = e.target as HTMLInputElement;
  if (r.name === 'pay') {
    payMode = r.value as PayMode;
    renderMenu();
  }
});

async function post<T>(url: string, body: unknown): Promise<T> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return (await r.json()) as T;
  } catch {
    return { ok: false, error: 'No connection. Try again.' } as T;
  }
}

async function checkout() {
  if (busy || !count()) return;
  setBusy(true);
  const body: CheckoutRequest = { initData: tg?.initData ?? '', branchId: menu.id, cart: [...cart].map(([sku, qty]) => ({ sku, qty })), payMode };
  const res = await post<CheckoutResponse>('/api/order', body);
  setBusy(false);
  if (!res.ok) {
    tg?.HapticFeedback?.notificationOccurred('error');
    return renderMenu(res.error ?? 'Something went wrong.');
  }
  cart.clear();
  tg?.HapticFeedback?.notificationOccurred('success');
  // Prepay: the order exists (kitchen sees WAITING FOR GRAM); payment is the next, explicit tap.
  if (res.pay) return renderPay(res.code!, res.total!, res.currency!, res.pay);
  renderDone(res.code!, `${fmt(res.total!, res.currency)} · pay at pickup`, 'none');
}

// ---------------- done / pay screens ----------------

function renderDone(code: string, line: string, pay: 'none' | 'sent') {
  const msg =
    pay === 'sent'
      ? 'Payment sent. The kitchen sees PAID as soon as it lands on chain, usually within seconds.'
      : 'It’s on the kitchen’s screen now. We’ll message you in this chat when it’s ready.';
  root.innerHTML = `<div class="done">
      <p class="label">${pay === 'sent' ? 'Paid' : 'Order placed'}</p>
      <div class="code board">${esc(code)}</div>
      <p class="line">${esc(line)}</p>
      <p class="what">${msg}</p>
      <p class="rail" aria-label="Order sent to the kitchen; next: ready"><span class="on">Sent</span><i></i><span class="on">Kitchen</span><i></i><span>Ready</span></p>
      ${menu ? '<button class="linkbtn" type="button" id="again">Order something else</button>' : ''}
    </div>`;
  root.querySelector('#again')?.addEventListener('click', () => {
    payMode = 'pickup_cash';
    renderMenu();
    window.scrollTo(0, 0);
  });
  if (inTelegram) {
    mainAction = () => tg!.close();
    setButton('Back to chat');
  } else setButton(null);
}

let offWallet: (() => void) | null = null;

/** Pay screen: shows the wallet state and offers exactly one next tap. */
async function renderPay(code: string, total: number, currency: string, p: PayRequest) {
  root.innerHTML = `<div class="done">
      <p class="label">Pay for order</p>
      <div class="code board">${esc(code)}</div>
      <p class="line">${fmt(total, currency)} ≈ ${esc(p.amountLabel)}</p>
      <p class="what">TON testnet, demo rate. It goes straight from your wallet to the shop’s wallet.</p>
      <p id="wallet" class="note"></p>
      <div class="err" role="alert"></div>
    </div>`;
  setButton('Loading wallet…', false);
  const ui = await tonUI();
  const walletEl = root.querySelector('#wallet') as HTMLElement;
  const errEl = root.querySelector('.err') as HTMLElement;

  const update = () => {
    const w = ui.wallet;
    if (!w) {
      walletEl.textContent = 'No wallet connected yet.';
      mainAction = () => {
        errEl.textContent = '';
        void ui.openModal();
      };
      return setButton('Connect wallet');
    }
    const addr = shortAddr(w.account.address);
    if (w.account.chain !== TESTNET) {
      walletEl.textContent = `Connected ${w.device.appName} is on MAINNET.`;
      errEl.textContent = 'Switch the wallet app to Testnet, then reconnect.';
      mainAction = () => void ui.disconnect();
      return setButton('Disconnect wallet');
    }
    walletEl.textContent = `${w.device.appName} · testnet · ${addr}`;
    mainAction = async () => {
      if (busy) return;
      errEl.textContent = '';
      setBusy(true);
      const s = await payGram(ui, p);
      setBusy(false);
      if (s.ok) {
        offWallet?.();
        renderDone(code, `${fmt(total, currency)} · ${p.amountLabel}`, 'sent');
        tg?.HapticFeedback?.notificationOccurred('success');
      } else {
        errEl.textContent = s.error ?? 'Payment failed';
        tg?.HapticFeedback?.notificationOccurred('warning');
      }
    };
    setButton(`Pay ${p.amountLabel}`);
  };

  offWallet?.();
  offWallet = ui.onStatusChange(update);
  // Restoring an earlier session can hang forever when some wallet bridges are
  // unreachable (seen: ISP blocking a bridge host). Never block the screen on it:
  // draw now; onStatusChange redraws if the old connection comes back.
  await Promise.race([ui.connectionRestored.catch(() => false), new Promise((r) => setTimeout(r, 1500))]);
  update();
}

async function openPayPage(orderId: number) {
  root.innerHTML = '<header><h1>Loading payment…</h1></header>';
  const r = await post<{ ok: boolean; error?: string; paid?: boolean; code?: string; total?: number; currency?: string; pay?: PayRequest }>(
    `/api/pay/${orderId}`,
    { initData: tg?.initData ?? '' },
  );
  if (!r.ok || !r.pay) {
    root.innerHTML = `<div class="done"><p class="label">${r.paid ? 'Already paid' : 'Payment unavailable'}</p><p class="what">${esc(r.error ?? '')}</p></div>`;
    return setButton(null);
  }
  return renderPay(r.code!, r.total!, r.currency!, r.pay);
}

async function boot() {
  tg?.ready();
  tg?.expand();
  tg?.MainButton.setParams?.({ color: '#c25a14', text_color: '#ffffff' });
  const run = () => mainAction();
  if (inTelegram) tg!.MainButton.onClick(run);
  fallback.addEventListener('click', run);
  if (PAY_ORDER) return openPayPage(PAY_ORDER);
  try {
    menu = await (await fetch(`/api/menu/${encodeURIComponent(BRANCH)}`)).json();
    renderMenu();
  } catch {
    root.innerHTML = '<header><h1>Menu unavailable</h1><p>Check your connection and reopen.</p></header>';
  }
}

void boot();
