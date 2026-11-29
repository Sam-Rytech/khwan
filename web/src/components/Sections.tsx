import {useEffect, useState, type MouseEvent, type ReactNode} from 'react';
import {closing, gram, hero, links, nav, ordering, problem, safety, staff} from '../content';
import {useFitText} from '../hooks/useFitText';
import {useReveals} from '../hooks/useReveals';
import {scrollToHash} from '../lib/scroll';

function go(e: MouseEvent<HTMLAnchorElement>, then?: () => void) {
  const hash = e.currentTarget.getAttribute('href');
  if (!hash?.startsWith('#')) return;
  e.preventDefault();
  then?.();
  scrollToHash(hash);
}

/** The mark: a ticket hanging from the rail. */
function Mark({className = ''}: {className?: string}) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M2 6.5h20" stroke="currentColor" strokeWidth="1.8" />
      <rect x="7" y="6.5" width="7" height="12" fill="var(--color-saffron)" />
    </svg>
  );
}

function Pill({href, children, primary = false}: {href: string; children: ReactNode; primary?: boolean}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 rounded-full px-5 py-3 text-[0.9375rem] font-medium transition-colors duration-200 ${
        primary ? 'bg-ink text-paper hover:bg-saffron' : 'text-ink ring-1 ring-ink/25 hover:ring-ink'
      }`}
    >
      {children}
      <span aria-hidden="true">→</span>
    </a>
  );
}

function Eyebrow({children}: {children: ReactNode}) {
  return <p className="font-mono text-label text-saffron uppercase">{children}</p>;
}

export function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-rule/70 bg-paper/95 pb-3 backdrop-blur sm:pb-4">
      <div className="flex items-center justify-between px-4 pt-4 sm:px-6 sm:pt-5 md:px-[5vw]">
        <a href="#top" onClick={(e) => go(e)} className="flex items-center gap-2" aria-label="Khwan, back to top">
          <Mark className="size-6" />
          <span className="board text-[1.375rem] leading-none tracking-[0.04em]">Khwan</span>
        </a>
        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {nav.map((item) => (
            <a key={item.href} href={item.href} onClick={(e) => go(e)} className="font-mono text-label text-ink/70 uppercase transition-colors duration-200 hover:text-ink">
              {item.label}
            </a>
          ))}
          <a href={links.bot} target="_blank" rel="noopener noreferrer" className="rounded-full bg-ink px-4 py-2 font-mono text-label text-paper uppercase transition-colors duration-200 hover:bg-saffron">
            Order
          </a>
        </nav>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="menu" className="font-mono text-label uppercase md:hidden">
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      <div id="menu" inert={!open} className={`fixed inset-0 -z-10 flex flex-col justify-center gap-5 bg-paper px-6 transition-opacity duration-300 md:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        {nav.map((item, i) => (
          <a key={item.href} href={item.href} onClick={(e) => go(e, () => setOpen(false))} className="board flex items-baseline gap-4 text-[2.5rem] leading-none">
            <span className="font-mono text-label text-saffron">0{i + 1}</span>
            {item.label}
          </a>
        ))}
        <a href={links.bot} target="_blank" rel="noopener noreferrer" className="mt-4 font-mono text-label uppercase underline underline-offset-4">
          {hero.primary}
        </a>
      </div>
    </header>
  );
}

function useClocks() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  return hero.clocks.map((c) => {
    const m = (now.getUTCHours() * 60 + now.getUTCMinutes() + c.offset * 60) % 1440;
    return {city: c.city, time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`};
  });
}

export function Hero() {
  const clocks = useClocks();
  return (
    <section id="top" aria-labelledby="hero-title" className="relative flex min-h-[100svh] flex-col px-4 pt-24 pb-6 sm:px-6 md:px-[5vw] md:pt-28 md:pb-8">
      <div className="enter">
        <Eyebrow>{hero.eyebrow}</Eyebrow>
        <h1 id="hero-title" className="board mt-4 text-hero">
          {hero.title[0]}
          <br />
          {hero.title[1]}
          <br />
          <span className="text-saffron">{hero.title[2]}</span>
        </h1>
      </div>

      {/* The rail, with today's ticket hanging from it. */}
      <div className="relative -mx-4 mt-8 sm:-mx-6 md:-mx-[5vw] md:mt-10" aria-hidden="true">
        <div className="h-[3px] w-full bg-ink" />
      </div>
      <div className="grid flex-1 gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-[4vw]">
        <div className="enter order-2 flex flex-col justify-between gap-6 pt-6 [animation-delay:0.35s] md:order-1 md:pt-8">
          <div>
            <p className="max-w-[34rem] text-lead text-ink/80">{hero.body}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Pill href={links.bot} primary>
                {hero.primary}
              </Pill>
              <Pill href={links.code}>{hero.secondary}</Pill>
            <Pill href={links.video}>{hero.video}</Pill>
            </div>
          </div>
          <dl className="flex gap-8 font-mono text-label text-muted uppercase">
            {clocks.map((c) => (
              <div key={c.city}>
                <dt>{c.city}</dt>
                <dd className="tnum mt-1 text-[0.9375rem] text-ink">{c.time}</dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="enter order-1 m-0 md:order-2 [animation-delay:0.2s]">
          <div className="relative ml-auto w-full max-w-[40rem] origin-top">
            <img src="/img/ticket-new.png" alt="Ticket #14 on the glasses: 2 plov, a samsa and 2 green tea for Aziz, unpaid, collect 118,000 UZS." width={576} height={288} fetchPriority="high" className="mt-5 block h-auto w-full rounded-[8px] shadow-[0_24px_48px_-24px_rgba(29,26,22,0.7)]" />
            <figcaption className="mt-3 font-mono text-[0.625rem] tracking-[0.12em] text-muted uppercase">{hero.caption}</figcaption>
          </div>
        </figure>
      </div>
    </section>
  );
}

export function Problem() {
  const ref = useReveals<HTMLElement>();
  return (
    <section ref={ref} aria-labelledby="problem-title" className="bg-ink px-4 py-24 text-paper sm:px-6 md:px-[5vw] md:py-36">
      <div className="grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-[5vw]">
        <div data-reveal>
          <Eyebrow>{problem.eyebrow}</Eyebrow>
          <h2 id="problem-title" className="board mt-4 text-display">
            {problem.heading}
          </h2>
        </div>
        <div data-reveal style={{transitionDelay: '100ms'}} className="grid content-end gap-5 text-body text-paper/75">
          {problem.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </div>
      <dl className="mt-16 grid gap-x-8 border-t border-paper/20 sm:grid-cols-3">
        {problem.facts.map((f, i) => (
          <div key={f.label} data-reveal style={{transitionDelay: `${i * 90}ms`}} className="pt-6 pb-4">
            <dt className="sr-only">{f.label}</dt>
            <dd className="m-0">
              <span className="board tnum block text-[clamp(3.5rem,8vw,7.5rem)] leading-[0.85] text-saffron">{f.value}</span>
              <span className="mt-3 block font-mono text-label text-paper/60 uppercase">{f.label}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Ordering() {
  const ref = useReveals<HTMLElement>();
  return (
    <section ref={ref} id="ordering" aria-labelledby="ordering-title" className="bg-paper px-4 py-24 sm:px-6 md:px-[5vw] md:py-36">
      <div data-reveal className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>{ordering.eyebrow}</Eyebrow>
          <h2 id="ordering-title" className="board mt-4 text-display">
            {ordering.heading}
          </h2>
        </div>
        <p className="max-w-[26rem] text-body text-ink/70">{ordering.body}</p>
      </div>
      <ol className="mt-14 grid gap-x-8 md:grid-cols-3">
        {ordering.ways.map((w, i) => (
          <li key={w.name} data-reveal style={{transitionDelay: `${i * 90}ms`}} className="border-t-[3px] border-ink pt-5 pb-10">
            <span className="board block text-[4.5rem] leading-[0.8] text-saffron">0{i + 1}</span>
            <h3 className="board-soft mt-5 text-[1.625rem] leading-tight">{w.name}</h3>
            <p className="mt-3 max-w-[22rem] text-body text-ink/70">{w.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Gram() {
  const ref = useReveals<HTMLElement>();
  return (
    <section ref={ref} id="gram" aria-labelledby="gram-title" className="bg-paper px-4 py-24 sm:px-6 md:px-[5vw] md:py-36">
      <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-[5vw]">
        <div data-reveal>
          <Eyebrow>{gram.eyebrow}</Eyebrow>
          <h2 id="gram-title" className="board mt-4 text-display">
            {gram.heading}
          </h2>
          <p className="mt-6 max-w-[34rem] text-body text-ink/75">{gram.body}</p>
          <p className="mt-4 max-w-[34rem] text-body text-ink/75">{gram.how}</p>
          <p className="mt-6 font-mono text-label text-muted uppercase">{gram.note}</p>
        </div>

        <div className="grid content-center gap-10">
          {/* Customer wallet → shop wallet, with Khwan only watching. */}
          <div data-reveal className="relative" role="img" aria-label={`Payment flows from the ${gram.from.toLowerCase()} directly to the ${gram.to.toLowerCase()}; Khwan only reads the shop wallet.`}>
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-white px-4 py-2.5 text-[0.875rem] font-medium shadow-[0_1px_0_rgba(0,0,0,0.06)]">{gram.from}</span>
              <span className="relative mx-1 h-[3px] flex-1 bg-ink">
                <span className="absolute top-1/2 left-0 size-3 -translate-y-1/2 animate-[coin_2.8s_cubic-bezier(0.65,0,0.35,1)_infinite] rounded-full bg-saffron motion-reduce:hidden" />
              </span>
              <span className="rounded-full bg-ink px-4 py-2.5 text-[0.875rem] font-medium text-paper">{gram.to}</span>
            </div>
            <p className="mt-3 text-center font-mono text-label text-saffron uppercase">{gram.memo}</p>
            <div className="mx-auto mt-4 h-8 w-px border-l border-dashed border-ink/40" />
            <p className="text-center font-mono text-label text-muted uppercase">{gram.watcher}</p>
          </div>
          <figure data-reveal className="m-0">
            <img src={gram.shot.src} alt={gram.shot.alt} width={576} height={288} loading="lazy" className="block h-auto w-full rounded-[8px] shadow-[0_24px_48px_-24px_rgba(29,26,22,0.7)]" />
            <figcaption className="mt-3 text-[0.875rem] text-ink/65">{gram.shot.caption}</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

export function Staff() {
  const ref = useReveals<HTMLElement>();
  return (
    <section ref={ref} aria-labelledby="staff-title" className="bg-paper-2 px-4 py-24 sm:px-6 md:px-[5vw] md:py-32">
      <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-center md:gap-[6vw]">
        <div data-reveal>
          <Eyebrow>{staff.eyebrow}</Eyebrow>
          <h2 id="staff-title" className="board mt-4 text-display">
            {staff.heading}
          </h2>
          <p className="mt-6 max-w-[34rem] text-body text-ink/75">{staff.body}</p>
        </div>
        <div data-reveal style={{transitionDelay: '120ms'}} aria-label="Example staff group message">
          <div className="rounded-[18px] rounded-bl-[4px] bg-white p-4 shadow-[0_1px_0_rgba(0,0,0,0.06)]">
            <p className="font-semibold">{staff.message[0]}</p>
            {staff.message.slice(1).map((l) => (
              <p key={l} className="tnum mt-1 text-[0.9375rem] text-ink/75">
                {l}
              </p>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {staff.buttons.map((b) => (
              <span key={b} className="rounded-[10px] bg-white/70 px-2 py-2.5 text-center text-[0.8125rem] ring-1 ring-rule">
                {b}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Safety() {
  const ref = useReveals<HTMLElement>();
  return (
    <section ref={ref} id="safety" aria-labelledby="safety-title" className="bg-paper px-4 py-24 sm:px-6 md:px-[5vw] md:py-36">
      <div data-reveal>
        <Eyebrow>{safety.eyebrow}</Eyebrow>
        <h2 id="safety-title" className="board mt-4 text-display">
          {safety.heading}
        </h2>
      </div>
      <dl className="mt-12 border-t-[3px] border-ink">
        {safety.items.map((s) => (
          <div key={s.k} data-reveal className="grid gap-1 border-b border-rule py-5 md:grid-cols-[14rem_1fr] md:gap-8">
            <dt className="font-mono text-label text-saffron uppercase md:pt-1">{s.k}</dt>
            <dd className="m-0 text-body text-ink/80">{s.v}</dd>
          </div>
        ))}
      </dl>
      <a href={links.security} target="_blank" rel="noopener noreferrer" className="mt-8 inline-block font-mono text-label uppercase underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
        {safety.more} →
      </a>
    </section>
  );
}

export function Closing() {
  const fit = useFitText<HTMLSpanElement>();
  return (
    <footer className="bg-ink px-4 pt-20 pb-8 text-paper sm:px-6 md:px-[5vw]">
      <div className="flex flex-wrap gap-3">
        <a href={links.bot} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-saffron px-5 py-3 text-[0.9375rem] font-medium text-paper transition-colors duration-200 hover:bg-paper hover:text-ink">
          {hero.primary} <span aria-hidden="true">→</span>
        </a>
        <a href={links.code} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full px-5 py-3 text-[0.9375rem] font-medium ring-1 ring-paper/30 transition-colors duration-200 hover:ring-paper">
          {hero.secondary} <span aria-hidden="true">→</span>
        </a>
        <a href={links.video} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full px-5 py-3 text-[0.9375rem] font-medium ring-1 ring-paper/30 transition-colors duration-200 hover:ring-paper">
          {hero.video} <span aria-hidden="true">→</span>
        </a>
      </div>
      <div className="mt-14 overflow-hidden" aria-hidden="true">
        <span ref={fit} className="board inline-block leading-[0.78] whitespace-nowrap">
          {closing.wordmark}
        </span>
      </div>
      <div className="mt-4 h-[3px] bg-saffron" aria-hidden="true" />
      <p className="mt-6 max-w-[44rem] text-[0.9375rem] text-paper/75">{closing.meaning}</p>
      <div className="mt-8 flex flex-col gap-4 font-mono text-label text-paper/55 uppercase md:flex-row md:items-start md:justify-between">
        <p className="max-w-[44rem] text-[0.8125rem] leading-relaxed tracking-[0.02em] normal-case">{closing.line}</p>
        <nav aria-label="Links" className="flex gap-6">
          <a href={links.code} target="_blank" rel="noopener noreferrer" className="hover:text-paper">
            GitHub
          </a>
          <a href={links.bot} target="_blank" rel="noopener noreferrer" className="hover:text-paper">
            Telegram
          </a>
          <a href={links.licence} target="_blank" rel="noopener noreferrer" className="hover:text-paper">
            MIT licence
          </a>
        </nav>
      </div>
    </footer>
  );
}
