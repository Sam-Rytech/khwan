import {useEffect, useRef} from 'react';
import {tickets as screens} from '../content';
import {clamp, pinProgress, range} from '../lib/math';
import {onFrame} from '../lib/scroll';

/**
 * Every ticket state, as a reel. The section pins and the reel slides
 * sideways with the scroll; the capture nearest the focus line is lit, the
 * rest dim back like a display at low brightness.
 */

const SECTION_VH = 320;

export function Tickets() {
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLOListElement>(null);
  const cardRefs = useRef<HTMLLIElement[]>([]);
  const barRef = useRef<HTMLSpanElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let lastP = -1;
    return onFrame(() => {
      const root = rootRef.current;
      const track = trackRef.current;
      if (!root || !track) return;
      const {p, rect, vh} = pinProgress(root);
      if (rect.bottom < 0 || rect.top > vh) return;
      if (Math.abs(p - lastP) < 0.00005) return;
      lastP = p;

      const vw = window.innerWidth;
      const k = range(p, 0.04, 0.96);
      const travel = Math.max(0, track.offsetLeft + track.scrollWidth - vw * 0.94);
      track.style.transform = `translate3d(${-k * travel}px, 0, 0)`;

      const focus = vw < 768 ? 0.5 : 0.62;
      let nearest = 0;
      let best = Infinity;
      cardRefs.current.forEach((card, i) => {
        const r = card.getBoundingClientRect();
        const off = (r.left + r.width / 2 - vw * focus) / vw;
        const a = clamp(Math.abs(off) * 1.8);
        card.style.opacity = String(1 - a * 0.3);
        card.style.transform = `scale(${1 - a * 0.06})`;
        if (Math.abs(off) < best) {
          best = Math.abs(off);
          nearest = i;
        }
      });
      barRef.current!.style.transform = `scaleX(${k})`;
      countRef.current!.textContent = String(nearest + 1).padStart(2, '0');
    });
  }, []);

  return (
    <section ref={rootRef} id="tickets" aria-labelledby="tickets-title" className="relative bg-paper" style={{height: `${SECTION_VH}svh`}}>
      <div className="sticky top-0 flex h-screen-s flex-col justify-center overflow-hidden md:flex-row md:items-center md:justify-start">
        <div className="relative z-10 shrink-0 px-4 sm:px-6 md:w-[34vw] md:self-stretch md:flex md:flex-col md:justify-center md:bg-paper md:pr-10 md:pl-[5vw] md:shadow-[48px_0_48px_var(--color-paper)]">
          <p className="font-mono text-label text-saffron uppercase">{screens.eyebrow}</p>
          <h2 id="tickets-title" className="mt-4 board text-[clamp(2.25rem,4vw,3.75rem)] leading-[0.92] text-ink">
            {screens.heading}
          </h2>
          <p className="mt-5 max-w-[24rem] text-body text-ink/70">{screens.body}</p>
          <div className="mt-8 flex items-center gap-4 font-mono text-label text-muted uppercase" aria-hidden="true">
            <span>
              <span ref={countRef} className="tnum text-ink">
                01
              </span>{' '}
              / {String(screens.items.length).padStart(2, '0')}
            </span>
            <span className="relative h-px w-32 bg-rule">
              <span ref={barRef} className="absolute inset-0 origin-left bg-saffron" style={{transform: 'scaleX(0)'}} />
            </span>
          </div>
        </div>

        <ol ref={trackRef} className="mt-10 flex gap-5 pl-4 will-change-transform sm:pl-6 md:mt-0 md:gap-8 md:pl-0">
          {screens.items.map((s, i) => (
            <li
              key={s.src}
              ref={(el) => {
                if (el) cardRefs.current[i] = el;
              }}
              className="w-[82vw] shrink-0 sm:w-[60vw] md:w-[clamp(22rem,38vw,36rem)]"
            >
              <figure className="m-0">
                <div className="relative overflow-hidden rounded-[6px] bg-black shadow-[0_20px_40px_-24px_rgba(29,26,22,0.6)]">
                  <img src={s.src} alt={`${s.title}: ${s.body}`} width={576} height={288} loading="lazy" decoding="async" className="block h-auto w-full" />
                </div>
                <figcaption className="mt-4 flex gap-4">
                  <span className="font-mono text-label text-saffron uppercase">{s.tag}</span>
                  <span>
                    <span className="block board-soft text-[1.25rem] text-ink">{s.title}</span>
                    <span className="mt-1 block text-[0.875rem] leading-relaxed text-ink/60">{s.body}</span>
                  </span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
