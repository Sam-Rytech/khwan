import {useEffect, useRef, useState} from 'react';
import {rail} from '../content';
import {clamp, easeOutCubic, pinProgress, range} from '../lib/math';
import {onFrame} from '../lib/scroll';

/**
 * One order, followed down the rail. The section pins while a typed Telegram
 * message becomes a ticket: the out-rail draws from the chat to the glasses,
 * the ticket ages minute by minute, a tap sends READY back along the return
 * rail, and cash closes it. Rails, rider and clock are written per frame;
 * only the half-beat stage (about ten changes) goes through React.
 */

const SECTION_VH = 520;
const WINDOW = [0.05, 0.93] as const;
const BEATS = rail.beats.length;

const ORDER_AT = 14 * 60 + 5; // 14:05 Tashkent
const READY_AT = 14 * 60 + 19;
const PAID_AT = 14 * 60 + 24;

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;

function Bubble({me = false, children, className = ''}: {me?: boolean; children: React.ReactNode; className?: string}) {
  return (
    <div
      className={`bubble max-w-[88%] rounded-[16px] px-3.5 py-2.5 text-[0.8125rem] leading-snug whitespace-pre-line md:text-[0.875rem] ${
        me ? 'justify-self-end rounded-br-[4px] bg-ink text-paper' : 'justify-self-start rounded-bl-[4px] bg-white text-ink shadow-[0_1px_0_rgba(0,0,0,0.06)]'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function OrderRail() {
  const rootRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const ageRef = useRef<HTMLSpanElement>(null);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    let lastP = -1;
    let current = 0;
    return onFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      const {p, rect, vh} = pinProgress(root);
      if (rect.bottom < 0 || rect.top > vh) return;
      if (Math.abs(p - lastP) < 0.00005) return;
      lastP = p;

      const u = range(p, ...WINDOW) * BEATS;
      const beat = clamp(Math.floor(u), 0, BEATS - 1);
      const k = clamp(u - beat);
      const next = Math.min(BEATS - 0.5, Math.floor(u * 2) / 2);
      if (next !== current) {
        current = next;
        setStage(next);
      }

      const out = beat < 1 ? 0 : beat === 1 ? easeOutCubic(clamp(k * 1.25)) : 1;
      const back = beat < 3 ? 0 : beat === 3 ? easeOutCubic(clamp(k * 1.4)) : 1;
      railRef.current!.style.setProperty('--out', out.toFixed(4));
      railRef.current!.style.setProperty('--back', back.toFixed(4));

      let minute = ORDER_AT;
      if (beat === 2) minute = ORDER_AT + k * (READY_AT - ORDER_AT - 1);
      else if (beat === 3) minute = READY_AT;
      else if (beat === 4) minute = READY_AT + k * (PAID_AT - READY_AT);
      clockRef.current!.textContent = hhmm(minute);
      if (ageRef.current) ageRef.current.textContent = `${Math.floor(minute - ORDER_AT)} min ago`;
    });
  }, []);

  const beat = Math.floor(stage);
  const b = rail.beats[beat];
  const hasTicket = stage >= 2;
  const ready = stage >= 3;
  const paid = stage >= 4;

  return (
    <section ref={rootRef} id="rail" aria-labelledby="rail-title" className="relative bg-paper" style={{height: `${SECTION_VH}svh`}}>
      <div className="sticky top-0 flex h-screen-s flex-col overflow-hidden px-4 pt-[4.25rem] pb-4 sm:px-6 md:px-[5vw] md:pt-24 md:pb-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-mono text-label text-saffron uppercase">{rail.eyebrow}</p>
            <h2 id="rail-title" className="board mt-2 text-[clamp(1.75rem,4.6vw,4.25rem)] leading-[0.9] md:mt-3">
              {rail.heading}
            </h2>
          </div>
          <p className="shrink-0 text-right font-mono text-label text-muted uppercase" aria-hidden="true">
            Tashkent
            <span ref={clockRef} className="tnum mt-1 block text-[0.9375rem] text-ink md:text-[1.25rem]">
              14:05
            </span>
          </p>
        </div>

        {/* The stage: chat, rail, glasses. */}
        <div className="mt-3 grid min-h-0 flex-1 grid-rows-[auto_2.25rem_auto] content-center gap-2 md:mt-6 md:grid-cols-[minmax(17rem,24rem)_minmax(4rem,1fr)_minmax(20rem,36vw)] md:grid-rows-1 md:items-center md:gap-0">
          {/* Customer's Telegram chat. */}
          <div className="rounded-[22px] bg-paper-2 p-3 ring-1 ring-rule md:p-4" aria-label={`Telegram chat between ${rail.customer} and the kitchen bot`}>
            <div className="flex items-center gap-2.5 border-b border-rule pb-2.5">
              <span className="grid size-7 place-items-center rounded-full bg-ink font-mono text-[0.6875rem] text-paper" aria-hidden="true">
                K
              </span>
              <span className="text-[0.8125rem] leading-tight font-semibold">
                Khwan Kitchen
                <span className="block font-normal text-muted">bot</span>
              </span>
            </div>
            <div className="mt-3 grid min-h-[7.5rem] content-end gap-2 md:min-h-[17rem]" aria-live="polite">
              {stage === 0 && (
                <div className="justify-self-end rounded-[16px] rounded-br-[4px] bg-ink/85 px-4 py-3" aria-label={`${rail.customer} is typing`}>
                  <span className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="size-1.5 animate-pulse rounded-full bg-paper" style={{animationDelay: `${i * 150}ms`}} />
                    ))}
                  </span>
                </div>
              )}
              {stage >= 0.5 && (
                <Bubble me className={ready ? 'max-md:hidden' : ''}>
                  {rail.typed}
                </Bubble>
              )}
              {stage >= 1 && <Bubble>{rail.received}</Bubble>}
              {stage >= 3.5 && <Bubble>{rail.ready}</Bubble>}
            </div>
          </div>

          {/* The rail. --out draws chat → pass, --back draws pass → chat. */}
          <div ref={railRef} className="relative mx-auto h-full w-24 md:mx-0 md:h-24 md:w-full" style={{['--out' as string]: 0, ['--back' as string]: 0}} aria-hidden="true">
            <div className="absolute top-0 left-[30%] h-full w-[3px] bg-rule md:top-[30%] md:left-0 md:h-[3px] md:w-full">
              <div className="size-full origin-top bg-ink [transform:scaleY(var(--out))] md:origin-left md:[transform:scaleX(var(--out))]" />
              <span className="absolute top-[calc(var(--out)*100%)] left-1/2 -translate-1/2 rounded-[3px] bg-saffron px-1.5 py-0.5 font-mono text-[0.625rem] text-paper md:top-1/2 md:left-[calc(var(--out)*100%)]" style={{opacity: 'min(1, calc(var(--out) * 20))'}}>
                #14
              </span>
            </div>
            <div className="absolute top-0 left-[70%] h-full w-[3px] bg-rule md:top-[70%] md:left-0 md:h-[3px] md:w-full">
              <div className="size-full origin-bottom bg-saffron [transform:scaleY(var(--back))] md:origin-right md:[transform:scaleX(var(--back))]" />
              <span className="absolute top-[calc((1-var(--back))*100%)] left-1/2 -translate-1/2 rounded-[3px] bg-ink px-1.5 py-0.5 font-mono text-[0.625rem] text-paper md:top-1/2 md:left-[calc((1-var(--back))*100%)]" style={{opacity: 'min(1, calc(var(--back) * 20))'}}>
                READY
              </span>
            </div>
            <span className="absolute top-[30%] left-1/2 -translate-y-[160%] -translate-x-1/2 font-mono text-[0.625rem] tracking-[0.1em] whitespace-nowrap text-muted uppercase max-md:hidden">
              Order → pass
            </span>
            <span className="absolute top-[70%] left-1/2 translate-y-[70%] -translate-x-1/2 font-mono text-[0.625rem] tracking-[0.1em] whitespace-nowrap text-muted uppercase max-md:hidden">
              Ready → customer
            </span>
          </div>

          {/* The glasses at the pass. */}
          <figure className="m-0 [container-type:inline-size]">
            <div className="lens relative aspect-[2/1] overflow-hidden rounded-[8px] p-[2.8cqw] text-[3.4cqw] leading-[1.4] shadow-[0_20px_40px_-24px_rgba(29,26,22,0.6)]" aria-label={hasTicket ? `Glasses ticket for order 14, ${paid ? 'paid cash' : ready ? 'ready, unpaid' : 'new, unpaid'}` : 'Glasses: no open orders'} role="img">
              <div className="flex justify-between">
                <span>{hasTicket ? `#14  OSHXONA  1/1${ready ? '  READY' : ''}` : 'OSHXONA · 0 open'}</span>
                <span>● LIVE 0s</span>
              </div>
              {hasTicket ? (
                <>
                  <div className="bubble mt-[1.6cqw]">
                    <span className="block">2× Plov · 1× Samsa · 2× Green tea</span>
                    <span className="block">
                      TELEGRAM · Aziz · <span ref={ageRef}>0 min ago</span>
                    </span>
                  </div>
                  <span key={paid ? 'p' : 'u'} className="bubble absolute bottom-[11cqw] left-[2.8cqw]">
                    {paid ? 'PAID · cash' : 'UNPAID · COLLECT 118,000 UZS'}
                  </span>
                  <span key={paid ? 'bp' : ready ? 'br' : 'bn'} className="bubble absolute bottom-[2.8cqw] left-[2.8cqw] whitespace-pre">
                    {paid ? 'READY · Tap = next   Hold = Collected' : ready ? 'READY · Tap = next   Hold = Paid cash' : 'Tap = READY          Hold = options'}
                  </span>
                </>
              ) : (
                <div className="mt-[1.6cqw]">
                  <span className="block">No open orders</span>
                  <span className="absolute bottom-[2.8cqw] left-[2.8cqw]">Waiting for Telegram</span>
                </div>
              )}
            </div>
            <figcaption className="mt-2 font-mono text-[0.625rem] tracking-[0.1em] text-muted uppercase max-md:hidden">G2 at the pass, rebuilt from the real ticket layout</figcaption>
          </figure>
        </div>

        <div className="mt-3 grid gap-3 md:mt-6 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:items-end md:gap-10">
          <div key={beat} className="animate-[beat-in_0.6s_cubic-bezier(0.2,0.7,0.1,1)]" aria-live="polite">
            <p className="font-mono text-label text-saffron uppercase">{b.time} · Tashkent</p>
            <h3 className="board-soft mt-1 text-[1.375rem] leading-tight md:mt-2 md:text-[2rem]">{b.title}</h3>
            <p className="mt-1 max-w-[36rem] text-[0.8125rem] leading-relaxed text-ink/70 md:mt-2 md:text-body">{b.body}</p>
          </div>
          <div className="flex gap-1.5" aria-hidden="true">
            {rail.beats.map((_, i) => (
              <span key={i} className={`h-[3px] flex-1 rounded-full transition-colors duration-500 ${i <= beat ? 'bg-saffron' : 'bg-rule'}`} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
