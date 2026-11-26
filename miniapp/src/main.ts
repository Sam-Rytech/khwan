// Khwan Mini App (R0): menu → cart → pay mode → checkout.
// initData goes to the server, which validates it before creating the order.
// Gram payment options arrive in R2; for now pay-at-pickup cash.

import type { CheckoutRequest, CheckoutResponse, PayMode } from '../../shared/protocol';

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
    isVisible: boolean;
  };
  close(): void;
}

const tg: TgWebApp | undefined = (window as any).Telegram?.WebApp;
const inTelegram = !!tg?.initData;
const BRANCH = new URLSearchParams(location.search).get('branch') ?? 'tashkent';

interface MenuView {
  id: string;
  name: string;
  city: string;
  currency: string;
  menu: { sku: string; name: string; price: number }[];
}

let menu: MenuView;
const cart = new Map<string, number>();
let payMode: PayMode = 'pickup_cash';
let busy = false;

const root = document.getElementById('root')!;
const fallback = document.getElementById('fallback') as HTMLButtonElement;

const fmt = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${menu.currency}`;
const total = () => menu.menu.reduce((a, m) => a + (cart.get(m.sku) ?? 0) * m.price, 0);
const count = () => [...cart.values()].reduce((a, b) => a + b, 0);

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function renderMenu(error = '') {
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
      <label><input type="radio" name="pay" value="pickup_cash" ${payMode === 'pickup_cash' ? 'checked' : ''}/>
        <span>Pay at pickup, cash<small>Pay at the counter when you collect.</small></span></label>
      <label class="off"><input type="radio" name="pay" value="prepay_gram" disabled/>
        <span>Pay now with Gram<small>Coming soon.</small></span></label>
    </div>
    <div class="total"><span>Total</span><span>${count() ? fmt(total()) : '—'}</span></div>
    <div class="err" role="alert">${esc(error)}</div>`;
  updateButton();
}

function updateButton() {
  const n = count();
  const label = n ? `Order ${n} item${n > 1 ? 's' : ''} · ${fmt(total())}` : 'Add something to order';
  if (inTelegram) {
    tg!.MainButton.setText(label);
    if (n && !busy) {
      tg!.MainButton.enable();
      tg!.MainButton.show();
    } else if (!n) tg!.MainButton.hide();
  } else {
    fallback.style.display = 'block';
    fallback.textContent = label;
    fallback.disabled = !n || busy;
  }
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
  if (r.name === 'pay') payMode = r.value as PayMode;
});

async function checkout() {
  if (busy || !count()) return;
  busy = true;
  if (inTelegram) tg!.MainButton.showProgress(false);
  updateButton();
  const body: CheckoutRequest = {
    initData: tg?.initData ?? '',
    branchId: menu.id,
    cart: [...cart].map(([sku, qty]) => ({ sku, qty })),
    payMode,
  };
  let res: CheckoutResponse;
  try {
    const r = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    res = await r.json();
  } catch {
    res = { ok: false, error: 'No connection. Try again.' };
  }
  busy = false;
  if (inTelegram) tg!.MainButton.hideProgress();
  if (!res.ok) {
    tg?.HapticFeedback?.notificationOccurred('error');
    return renderMenu(res.error ?? 'Something went wrong.');
  }
  tg?.HapticFeedback?.notificationOccurred('success');
  cart.clear();
  if (inTelegram) tg!.MainButton.hide();
  fallback.style.display = 'none';
  root.innerHTML = `<div class="done">
      <p>Your order</p>
      <div class="code">${esc(res.code ?? '')}</div>
      <p>${fmt(res.total ?? 0)} · pay at pickup</p>
      <p style="color:var(--hint)">We'll message you in this chat when it's ready.</p>
    </div>`;
}

async function boot() {
  tg?.ready();
  tg?.expand();
  if (inTelegram) tg!.MainButton.onClick(checkout);
  fallback.addEventListener('click', checkout);
  try {
    menu = await (await fetch(`/api/menu/${encodeURIComponent(BRANCH)}`)).json();
    renderMenu();
  } catch {
    root.innerHTML = '<header><h1>Menu unavailable</h1><p>Check your connection and reopen.</p></header>';
  }
}

void boot();
