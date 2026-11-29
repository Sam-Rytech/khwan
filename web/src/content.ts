/**
 * Every word on the page. The order in `rail` follows the real bot and glasses
 * wording for a typed order at the demo kitchen (Oshxona, Tashkent, demo prices).
 */

export const links = {
  bot: 'https://t.me/KhwanKitchenBot',
  code: 'https://github.com/Sam-Rytech/khwan',
  video: 'https://youtu.be/QOXFAj79txQ',
  security: 'https://github.com/Sam-Rytech/khwan/blob/main/docs/SECURITY.md',
  licence: 'https://github.com/Sam-Rytech/khwan/blob/main/LICENSE',
};

export const nav = [
  {label: 'The rail', href: '#rail'},
  {label: 'Ordering', href: '#ordering'},
  {label: 'Tickets', href: '#tickets'},
  {label: 'Gram', href: '#gram'},
  {label: 'Safety', href: '#safety'},
];

export const hero = {
  eyebrow: 'Order rail for small kitchens',
  title: ['From a message', 'to the pass,', 'in one tap.'],
  body: 'Customers order and pay inside Telegram. The cook sees one ticket at a time on Even Realities G2 glasses and marks it ready with a tap. The customer is told straight away.',
  caption: 'A ticket at the pass, captured in the Even Hub simulator.',
  primary: 'Order from the demo kitchen',
  secondary: 'Read the code',
  video: 'Watch the demo (1:16)',
  clocks: [
    {city: 'Tashkent', offset: 5},
    {city: 'Lagos', offset: 1},
  ],
};

export const rail = {
  eyebrow: 'One order',
  heading: 'Follow one order down the rail.',
  customer: 'Aziz',
  typed: '2 plov, a samsa and 2 green tea pls',
  received: 'Got it. Order #14: 2× Plov, 1× Samsa, 2× Green tea · 118,000 UZS, pay at pickup.\nWe’ll message you in this chat when it’s ready.',
  ready: 'Order #14 is ready.\nCome to the counter at Oshxona.\nPay at pickup: 118,000 UZS cash',
  beats: [
    {time: '14:05', title: 'Aziz types an order', body: 'No app, no form. A normal Telegram message to the kitchen’s bot, the way he already orders.'},
    {time: '14:05', title: 'The bot reads it', body: 'A rule-based reader matches every word to the menu and prices it on the server. Anything unclear goes to a person, never a guess.'},
    {time: '14:05', title: 'The pass sees one ticket', body: 'About a second later it is on the cook’s glasses: what to make, who it’s for, how long it has waited, what to collect.'},
    {time: '14:19', title: 'One tap: ready', body: 'The cook taps the glasses. Aziz gets his message in the same chat. Nobody picks up a phone.'},
    {time: '14:24', title: 'Paid, collected, gone', body: 'Hold for options: Paid cash, then Collected. An unpaid order can’t be handed over. The next ticket comes up.'},
  ],
};

export const problem = {
  eyebrow: 'Why',
  heading: 'Small kitchens already run on Telegram.',
  body: [
    'In a plov house the order system is a phone against the wall: messages, a few calls, a paper slip. The cook at the pass has busy hands and no time to scroll. Orders get missed, customers ask three times if it’s ready, and nobody is sure which pickups are still unpaid.',
    'Khwan keeps the customer where they already are and gives the pass a screen that needs no hands.',
  ],
  facts: [
    {value: '1 sec', label: 'from message to glasses'},
    {value: '0', label: 'apps for the customer to install'},
    {value: '7 days', label: 'then finished orders are deleted'},
  ],
};

export const ordering = {
  eyebrow: 'Ordering',
  heading: 'Three ways in. One queue.',
  body: 'Every order lands in the same queue, oldest first, and every reply goes back the way it came.',
  ways: [
    {name: 'Tap the menu', body: 'The bot’s Menu button opens a Mini App: pick dishes, choose how to pay, done. Telegram’s signature is checked before an order exists.'},
    {name: 'Just type it', body: '“2 plov and a green tea” becomes an order. If any word is unclear the cook gets a CHECK DM ticket instead of a guess. No AI reads the messages.'},
    {name: 'Message the shop', body: 'With Telegram Business, messages to the kitchen’s own account become orders the same way. Built; needs Telegram Premium on the owner’s account.'},
  ],
};

export const tickets = {
  eyebrow: 'At the pass',
  heading: 'Every ticket, as the glasses show it.',
  body: 'Tap marks it ready. Swipe moves through the queue. Hold for out of stock, ten more minutes, paid cash, collected or cancel.',
  items: [
    {src: '/img/ticket-new.png', tag: 'New', title: 'Cash at pickup', body: 'The glasses say what to collect.'},
    {src: '/img/ticket-ready-unpaid.png', tag: 'Ready', title: 'Ready, unpaid', body: 'It can’t be marked collected until it’s paid.'},
    {src: '/img/ticket-waiting-gram.png', tag: 'Gram', title: 'Waiting for Gram', body: 'Turns to PAID on its own when the payment lands.'},
    {src: '/img/ticket-paid-gram.png', tag: 'Gram', title: 'Paid with Gram', body: 'Paid from the customer’s wallet before cooking.'},
    {src: '/img/ticket-check.png', tag: 'Check', title: 'A person checks it', body: 'A message the reader couldn’t fully match.'},
    {src: '/img/ticket-problem.png', tag: 'Problem', title: 'Out of stock', body: 'The customer has already been told.'},
    {src: '/img/ticket-lagos.png', tag: 'Lagos', title: 'Second branch', body: 'Its own queue, menu and naira prices.'},
  ],
};

export const gram = {
  eyebrow: 'Paying',
  heading: 'Gram goes straight to the shop.',
  body: 'Customers pay now from their wallet, pay with Gram at pickup through a Pay now button in the “ready” message, or pay cash. Money moves from the customer’s wallet to the shop’s wallet; Khwan never holds it.',
  how: 'Each payment carries its order number. Khwan reads the shop’s wallet from the chain every few seconds, and the ticket turns PAID about a second after the payment lands.',
  note: 'Demo on TON testnet at a fixed demo rate. Testnet coins have no value.',
  from: 'Customer wallet',
  to: 'Shop wallet',
  memo: 'Comment KHWAN-14 · 2.63 Gram',
  watcher: 'Khwan watches, never holds',
  shot: {src: '/img/ticket-waiting-gram.png', alt: 'Ticket waiting for a Gram payment', caption: 'Waiting. It turns to PAID · Gram by itself.'},
};

export const staff = {
  eyebrow: 'Staff group',
  heading: 'One message per order, edited as it moves.',
  body: 'Each order is a single message in the kitchen’s Telegram group, with the same buttons as the glasses. No message storm, and anyone on shift can help.',
  message: ['#14 · READY · Oshxona', '2× Plov, 1× Samsa, 2× Green tea', 'Telegram · Aziz · 14:05 · ready 14:19', 'UNPAID · collect 118,000 UZS'],
  buttons: ['Paid cash', 'Collected', 'Cancel'],
};

export const safety = {
  eyebrow: 'Safety',
  heading: 'Run like a small real service.',
  items: [
    {k: 'Orders', v: 'Only from real Telegram users. Prices are set on the server, never by the client.'},
    {k: 'Messages', v: 'No AI reads them. Unclear ones go to a person.'},
    {k: 'Payments', v: 'Non-custodial and testnet only.'},
    {k: 'Data', v: 'Finished orders are deleted after 7 days. Rate limits stop spam.'},
    {k: 'Hardware', v: 'Tested in the official Even Hub simulator, not yet on G2 hardware.'},
    {k: 'Next', v: 'A Lagos branch in naira is set up. WhatsApp ordering for it is the next step.'},
  ],
  more: 'Read the security notes',
};

export const closing = {
  wordmark: 'KHWAN',
  meaning: 'Khwan: Middle Persian for tray, table. The root of dastarkhan, the shared food spread of Central Asia.',
  line: 'Built during the hackathon on DoraHacks, 23 to 29 November 2026. Independent project, not affiliated with Telegram, TON or Even Realities.',
};
