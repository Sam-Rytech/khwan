// The phone side of the glasses app: what the Even app shows on the staff
// phone while the glasses run Khwan. Rendered from the same queue as the
// glasses, only when the markup changes, so buttons stay clickable.

import type { TicketView } from '../../shared/protocol';
import type { FreshState } from './g2/freshness';
import { payText } from './screens/ticket';

export interface PhoneView {
  mode: 'connecting' | 'pairing' | 'queue';
  online: boolean;
  bot: string; // "@KhwanKitchenBot"
  code?: string;
  fresh?: FreshState;
  branchName?: string;
  tickets?: TicketView[];
  selectedId?: number | null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function chip(v: PhoneView): { text: string; tone: 'ok' | 'warn' | 'dim' } {
  if (!v.online) return { text: 'Connecting', tone: 'dim' };
  if (v.mode === 'pairing') return { text: 'Not paired', tone: 'warn' };
  if (v.mode !== 'queue') return { text: 'Syncing', tone: 'dim' };
  if (v.fresh === 'LIVE' || v.fresh === 'AGING') return { text: 'Live', tone: 'ok' };
  return { text: 'Reconnecting · taps locked', tone: 'warn' };
}

function age(t: TicketView): string {
  const m = Math.max(0, Math.floor((Date.now() - t.createdAt) / 60000));
  return m < 1 ? 'just now' : `${m} min ago`;
}

function pairing(v: PhoneView): string {
  const code = v.code ?? '';
  const spaced = code.replace(/(\d{3})(\d{3})/, '$1 $2');
  const handle = v.bot.replace(/^@/, '');
  return `
    <section class="panel">
      <p class="eyebrow">Pair these glasses</p>
      <p class="code" aria-label="Pairing code ${esc(code.split('').join(' '))}">${esc(spaced || '······')}</p>
      <ol class="steps">
        <li>Open <b>${esc(v.bot)}</b> in Telegram.</li>
        <li>Send <code>/pair ${esc(code)}</code></li>
        <li>The queue appears on the glasses. The code expires in 10 minutes.</li>
      </ol>
      <div class="actions">
        <a class="btn primary" href="https://t.me/${esc(handle)}" target="_blank" rel="noopener">Open ${esc(v.bot)}</a>
        ${code ? `<button class="btn" type="button" data-copy="/pair ${esc(code)}">Copy /pair ${esc(code)}</button>` : ''}
      </div>
    </section>
    <p class="hint">Then send <code>/staffhere</code> in your kitchen’s Telegram group to mirror every order there.</p>`;
}

function queue(v: PhoneView): string {
  const tickets = v.tickets ?? [];
  const rows = tickets.length
    ? tickets
        .map((t) => {
          const items = t.items.map((i) => `${i.qty}× ${esc(i.name)}`).join(' · ');
          const status = t.status === 'ready' ? 'Ready' : t.status === 'problem' ? 'Problem' : 'New';
          const paid = t.payStatus === 'paid';
          return `<li class="${t.id === v.selectedId ? 'on' : ''}">
            <span class="no">${esc(t.code)}</span>
            <span class="what">${items}<small>${esc(t.customerName)} · ${age(t)}${t.note ? ` · ${esc(t.note)}` : ''}</small></span>
            <span class="tag ${t.status}">${status}</span>
            <span class="pay ${paid ? 'paid' : ''}">${esc(payText(t))}</span>
          </li>`;
        })
        .join('')
    : '<li class="empty">No open orders. New ones appear here and on the glasses about a second after they’re placed.</li>';
  return `
    <section class="panel">
      <div class="head">
        <p class="eyebrow">${esc(v.branchName || 'Kitchen')}</p>
        <p class="count"><b>${tickets.length}</b> open</p>
      </div>
      <ul class="queue">${rows}</ul>
    </section>
    <p class="hint">On the glasses: tap = ready, swipe = next ticket, hold for out of stock, +10 min, paid cash, collected or cancel. Double-tap to exit.</p>`;
}

let root: HTMLElement | null = null;
let last = '';

export function mountPhone(el: HTMLElement | null) {
  root = el;
  root?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
    if (!b) return;
    const text = b.dataset.copy ?? '';
    void navigator.clipboard?.writeText(text).then(
      () => {
        b.textContent = 'Copied';
        setTimeout(() => (b.textContent = `Copy ${text}`), 1500);
      },
      () => undefined,
    );
  });
}

export function renderPhone(v: PhoneView) {
  if (!root) return;
  const c = chip(v);
  const body =
    v.mode === 'pairing'
      ? pairing(v)
      : v.mode === 'queue'
        ? queue(v)
        : `<section class="panel"><p class="muted">${v.online ? 'Syncing the queue…' : 'Connecting to the kitchen server…'}</p></section>`;
  const html = `
    <header class="top">
      <span class="mark"><i></i>KHWAN</span>
      <span class="chip ${c.tone}"><i></i>${esc(c.text)}</span>
    </header>
    ${body}
    <footer class="foot">Gram payments on TON testnet · <a href="https://khwan-kitchen.vercel.app" target="_blank" rel="noopener">khwan-kitchen.vercel.app</a></footer>`;
  if (html === last) return;
  last = html;
  root.innerHTML = html;
}
