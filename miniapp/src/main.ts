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
  HapticFeedback?: { impactOccurred(s: string): void; notificationOccurred(s: string): void };
  MainButton: {
    setText(t: string): void;
    show(): void;
    hide(): void;
    enable(): void;
    disable(): void;
    showProgress(leaveActive?: boolean): void;
    hideProgress(): void;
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
  menu: { sku: string; name: string; price: number }[];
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

// Loaded on first Gram use only: keeps the menu fast for cash orders.
let ton: TonConnectUI | null = null;
async function tonUI(): Promise<TonConnectUI> {
  if (!ton) {
    const { TonConnectUI } = await import('@tonconnect/ui');
    ton = new TonConnectUI({ manifestUrl: `${location.origin}/app/tonconnect-manifest.json` });
  }
  return ton;
}
const TESTNET = '-3' as const; // CHAIN.TESTNET

/** Make sure a wallet is connected; opens the TON Connect modal if needed. */
async function ensureWallet(): Promise<boolean> {
  const ui = await tonUI();
  if (ui.connected) return true;
  await ui.openModal();
  return new Promise((resolve) => {
    const off = ui.onStatusChange((w) => {
      if (w) {
        off();
        resolve(true);
      }
    });
    ui.onModalStateChange((s) => {
      if (s.status === 'closed' && !ui.connected) {
        off();
        resolve(false);
      }
    });
  });
}

/** Send the transfer. Money goes customer → shop wallet directly; network is forced to testnet. */
async function sendGram(p: PayRequest): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!(await ensureWallet())) return { ok: false, error: 'No wallet connected.' };
    await (await tonUI()).sendTransaction({
      validUntil: p.validUntil,
      network: TESTNET as any,
      messages: [{ address: p.address, amount: p.amountNano, payload: p.payload }],
    });
    return { ok: true };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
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
  return `<label class="${off ? 'off' : ''}"><input type="radio" name="pay" value="${value}" ${payMode === value ? 'checked' : ''} ${off ? 'disabled' : ''}/>
    <span>${title}<small>${sub}</small></span></label>`;
}

function renderMenu(error = '') {
  const g = menu.gram;
  const gramSub = (s: string) => (g.enabled ? s : 'Not set up yet.');
  root.innerHTML = `
    <header><h1>${esc(menu.name)}</h1><p>${esc(menu.city)} · order ahead, pick up at the counter</p></header>
    <ul class="menu">
      ${menu.menu
        .map((m) => {
          const q = cart.get(m.sku) ?? 0;
          return `<li class="item">
            <div class="info"><div class="name">${esc(m.name)}</div><div class="price">${fmt(m.price)}</div></div>
            <div class="stepper">
              ${q ? `<button data-sku="${m.sku}" data-d="-1" aria-label="Remove one ${esc(m.name)}">−</button><span class="qty">${q}</span>` : ''}
              <button class="add" data-sku="${m.sku}" data-d="1" aria-label="Add ${esc(m.name)}">+</button>
            </div>
          </li>`;
        })
        .join('')}
    </ul>
    <h2>Payment</h2>
    <div class="pay">
      ${payOption('pickup_cash', 'Pay at pickup, cash', 'Pay at the counter when you collect.', false)}
      ${payOption('pickup_gram', 'Pay at pickup, Gram', gramSub('We send a “Pay now” button when it is ready. Cash works too.'), !g.enabled)}
      ${payOption('prepay_gram', 'Pay now with Gram', gramSub('Pay from your wallet now; the kitchen sees PAID.'), !g.enabled)}
      ${g.enabled ? `<p class="note">Gram on TON <b>testnet</b> · demo rate 1 Gram = ${fmt(g.rate)}</p>` : ''}
    </div>
    <div class="total"><span>Total</span><span>${count() ? fmt(total()) + (payMode !== 'pickup_cash' && g.enabled ? ` ≈ ${gramOf(total())} Gram` : '') : '—'}</span></div>
    <div class="err" role="alert">${esc(error)}</div>`;
  const n = count();
  mainAction = checkout;
  setButton(n ? `${payMode === 'prepay_gram' ? 'Order & pay' : 'Order'} ${n} item${n > 1 ? 's' : ''} · ${fmt(total())}` : null, n > 0);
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
  if (!res.ok) {
    setBusy(false);
    tg?.HapticFeedback?.notificationOccurred('error');
    return renderMenu(res.error ?? 'Something went wrong.');
  }
  cart.clear();
  if (res.pay) {
    // Prepay: the order exists (kitchen sees PAYING…); now the wallet transfer.
    const r = await sendGram(res.pay);
    setBusy(false);
    return renderDone(res.code!, `${fmt(res.total!, res.currency)} · ${res.pay.amountLabel}`, r.ok ? 'sent' : 'failed', r.error, res.pay.orderId);
  }
  setBusy(false);
  tg?.HapticFeedback?.notificationOccurred('success');
  renderDone(res.code!, `${fmt(res.total!, res.currency)} · pay at pickup`, 'none');
}

// ---------------- done / pay screens ----------------

function renderDone(code: string, line: string, pay: 'none' | 'sent' | 'failed', error?: string, orderId?: number) {
  const msg =
    pay === 'sent'
      ? 'Payment sent ✓ The kitchen sees it as soon as it lands on chain (a few seconds).'
      : pay === 'failed'
        ? `Not paid yet: ${esc(error ?? '')} Your order is saved; use “Pay now” below or in the chat.`
        : 'We’ll message you in this chat when it’s ready.';
  root.innerHTML = `<div class="done">
      <p>Your order</p>
      <div class="code">${esc(code)}</div>
      <p>${esc(line)}</p>
      <p style="color:var(--hint)">${msg}</p>
    </div>`;
  if (pay === 'failed' && orderId) {
    mainAction = () => void openPayPage(orderId);
    setButton('Pay now with Gram');
  } else setButton(null);
  tg?.HapticFeedback?.notificationOccurred(pay === 'failed' ? 'warning' : 'success');
}

async function openPayPage(orderId: number) {
  root.innerHTML = '<header><h1>Loading payment…</h1></header>';
  const r = await post<{ ok: boolean; error?: string; paid?: boolean; code?: string; total?: number; currency?: string; pay?: PayRequest }>(
    `/api/pay/${orderId}`,
    { initData: tg?.initData ?? '' },
  );
  if (!r.ok || !r.pay) {
    root.innerHTML = `<div class="done"><p>${r.paid ? 'Already paid ✓' : 'Payment unavailable'}</p><p style="color:var(--hint)">${esc(r.error ?? '')}</p></div>`;
    return setButton(null);
  }
  const p = r.pay;
  root.innerHTML = `<div class="done">
      <p>Pay for order</p>
      <div class="code">${esc(r.code!)}</div>
      <p>${fmt(r.total!, r.currency)} ≈ <b>${esc(p.amountLabel)}</b></p>
      <p style="color:var(--hint)">TON testnet · demo rate · goes straight to the shop’s wallet</p>
      <div class="err" role="alert"></div>
    </div>`;
  mainAction = async () => {
    if (busy) return;
    setBusy(true);
    const s = await sendGram(p);
    setBusy(false);
    if (s.ok) renderDone(r.code!, `${fmt(r.total!, r.currency)} · ${p.amountLabel}`, 'sent');
    else (root.querySelector('.err') as HTMLElement).textContent = s.error ?? 'Payment failed';
  };
  setButton(`Pay ${p.amountLabel}`);
}

async function boot() {
  tg?.ready();
  tg?.expand();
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
