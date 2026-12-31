'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import PlanGrid from '@/components/site/PlanGrid';
import StatusPill from '@/components/site/StatusPill';
import type { Plan } from '@/lib/plans';
import { FAQS, SITE, waLink, type Program } from '@/lib/site';

const TICKER = [
  'Strength & free weights',
  'Cardio strip',
  'Functional turf lane',
  'Studio & yoga enquiries',
  'Personal training enquiries',
  'Sector 4, Bokaro',
  'Open Mon–Sat · 6 AM – 9:30 PM',
];

/**
 * Floor collage tiles. Every tile is a static real still from the gym's own walkthrough video
 * (refs/source_videos/gym_walkthrough_original.mp4): hand-picked crops of different objects and
 * zones from the clean entry-axis frames (f_0258, f_0264, f_0266, f_0267 — no title cards, no
 * mural, no ceremony footage) plus the real logo card. No video loops: stills only, so nothing moves.
 */
const FLOOR_TILES = [
  {
    img: '/images/gallery/real-ceiling-fan.webp',
    alt: 'Real footage from Club T3 GYM: a white three-blade ceiling fan on the black ceiling.',
  },
  {
    img: '/images/gallery/real-slogan-wall.webp',
    alt: 'Real footage from Club T3 GYM: the TRAIN · TRANSFORM · THRIVE slogan wall in black and orange under linear LED tubes.',
  },
  {
    img: '/images/gallery/real-pendant-lights.webp',
    alt: 'Real footage from Club T3 GYM: a V-shaped warm LED pendant light and a blue chevron LED light on the black ceiling.',
  },
  {
    img: '/images/gallery/real-treadmills.webp',
    alt: 'Real footage from Club T3 GYM: treadmill consoles and a rower on the rubber floor beside the turf lane.',
  },
  {
    img: '/images/gallery/real-turf-lane.webp',
    alt: 'Real footage from Club T3 GYM: the green turf lane running down the centre of the floor between the rubber floor and the wood-look floor.',
  },
  {
    img: '/images/gallery/real-brand-card.webp',
    alt: 'CLUB T3 logo card from the gym walkthrough video.',
  },
  {
    img: '/images/gallery/real-cove-columns.webp',
    alt: 'Real footage from Club T3 GYM: a blue chevron LED cove and orange-trimmed charcoal columns above the turf lane.',
  },
  {
    img: '/images/gallery/real-floor-zones.webp',
    alt: 'Real footage from Club T3 GYM: the rubber floor with treadmill decks on the left and the green turf lane on the right.',
  },
];

/** Desktop scatter offsets (vw / vh) and rotation for the converging photos. */
const SCATTER = [
  { x: -58, y: -42, r: -18 },
  { x: 56, y: -48, r: 15 },
  { x: -60, y: 34, r: 11 },
  { x: 62, y: 42, r: -15 },
  { x: -22, y: -68, r: 9 },
  { x: 28, y: 72, r: -11 },
  { x: -72, y: -6, r: 19 },
  { x: 72, y: 8, r: -19 },
];

/**
 * Phone scatter (vw / vh, rotation): the six tiles start as a loose, rotated
 * pile in the middle of the screen and deal themselves out into the 2 × 3 grid,
 * so every tile stays on screen at every scroll position.
 */
const MSCATTER = [
  { x: 10.5, y: 7.3, r: -10 },
  { x: -10.3, y: 7.3, r: 9 },
  { x: 1.6, y: -1.2, r: -7 },
  { x: -1.6, y: 1.2, r: 8 },
  { x: 10.5, y: -7.3, r: 7 },
  { x: -10.3, y: -7.3, r: -9 },
];

const GOALS = [
  {
    word: 'Get stronger.',
    label: 'Strength training',
    copy: 'Free weights, a squat rack and selectorised machines on the wood-floor strength side. Ask the front desk about a beginner induction.',
    img: '/images/gallery/goal-strength.webp',
    alt: 'Black-and-white training photo: three people lifting barbells in a gym (representative image).',
    href: '/programs',
    cta: 'See strength training',
  },
  {
    word: 'Lose fat.',
    label: 'Cardio & conditioning',
    copy: 'Treadmills, red spin bikes and a rower on one dedicated cardio strip beside the turf lane — for warm-ups, steady sessions and conditioning.',
    img: '/images/gallery/goal-cardio.webp',
    alt: 'Black-and-white training photo: a person running on a treadmill in front of large windows (representative image).',
    href: '/programs',
    cta: 'See cardio workouts',
  },
  {
    word: 'Move better.',
    label: 'Turf, studio & mobility',
    copy: 'A green sprint turf lane through the centre, plus a wood-floor studio for functional work and mobility. Yoga and personal training are enquiry-only.',
    img: '/images/gallery/goal-functional.webp',
    alt: 'Black-and-white training photo: a woman training with battle ropes in a gym (representative image).',
    href: '/programs',
    cta: 'See the programs',
  },
];

const STEPS = [
  {
    n: '01',
    title: 'Send an enquiry',
    copy: 'Share your name, mobile number and goal here. The team gets your details and calls you back during gym hours.',
  },
  {
    n: '02',
    title: 'Visit or ask for a trial',
    copy: 'Walk in Mon–Sat between 6:00 AM and 9:30 PM, or request a trial slot online and the gym confirms availability.',
  },
  {
    n: '03',
    title: 'Choose your plan',
    copy: 'Pick Ignite, Momentum or Elite. Every plan includes full access to the strength, cardio, turf and studio floor.',
  },
  {
    n: '04',
    title: 'Start training',
    copy: 'Get a floor walkthrough, learn the zones and begin your programme on the 2nd floor of Shree Mansion.',
  },
];

const ASK_ITEMS = [
  { title: 'Strength & free weights', hint: 'Squat rack · dumbbell bench · cable machines', href: '/programs' },
  { title: 'Cardio strip', hint: 'Treadmills · spin bikes · rower', href: '/programs' },
  { title: 'Turf lane & functional', hint: 'Sprint lane · open floor space', href: '/programs' },
  { title: 'Studio, yoga & mobility', hint: 'Chandelier studio · enquiry-only sessions', href: '/programs' },
  {
    title: 'Personal training',
    hint: 'Enquiry-only · ask about coach availability',
    href: waLink('Hi Club T3 GYM, I want to ask about personal training.'),
    external: true,
  },
  { title: 'Plans & free trial', hint: 'Ignite · Momentum · Elite · trial slots confirmed by the gym', href: '/membership' },
  { title: 'Timings & location', hint: 'Mon–Sat, 6 AM–9:30 PM · 2nd floor, Shree Mansion', href: '/contact' },
];

function StepArt({ step }: { step: number }) {
  if (step === 0) {
    return (
      <svg viewBox="0 0 420 360" className="t3-art-svg" aria-hidden focusable="false">
        <rect x="34" y="44" width="268" height="158" rx="34" fill="#0c0e11" />
        <path d="M92 202 L74 254 L148 202 Z" fill="#0c0e11" />
        <circle cx="108" cy="123" r="11" fill="#c8f53b" className="t3-pop" />
        <circle cx="168" cy="123" r="11" fill="#c8f53b" className="t3-pop" />
        <circle cx="228" cy="123" r="11" fill="#c8f53b" className="t3-pop" />
        <rect x="272" y="96" width="104" height="196" rx="24" fill="#f7f8f4" stroke="#0c0e11" strokeWidth="8" className="t3-draw" pathLength="1" />
        <path d="M312 110 H336" stroke="#0c0e11" strokeWidth="7" strokeLinecap="round" />
        <rect x="294" y="150" width="60" height="10" rx="5" fill="#c8f53b" className="t3-pop" />
        <rect x="294" y="176" width="44" height="10" rx="5" fill="#0c0e11" opacity=".28" />
        <rect x="294" y="202" width="56" height="10" rx="5" fill="#0c0e11" opacity=".28" />
        <circle cx="330" cy="252" r="16" fill="#0c0e11" className="t3-pop" />
        <path d="M322 252 L328 258 L339 246" fill="none" stroke="#c8f53b" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="t3-pop" />
      </svg>
    );
  }
  if (step === 1) {
    return (
      <svg viewBox="0 0 420 360" className="t3-art-svg" aria-hidden focusable="false">
        <rect x="38" y="54" width="252" height="224" rx="30" fill="#0c0e11" />
        <rect x="70" y="96" width="188" height="8" rx="4" fill="#c8f53b" />
        <rect x="70" y="128" width="66" height="58" rx="12" fill="#f7f8f4" />
        <path d="M86 157 L99 170 L121 145" fill="none" stroke="#0c0e11" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" className="t3-draw" pathLength="1" />
        <rect x="150" y="128" width="66" height="58" rx="12" fill="#f7f8f4" opacity=".22" />
        <rect x="70" y="200" width="146" height="10" rx="5" fill="#f7f8f4" opacity=".35" />
        <rect x="70" y="224" width="104" height="10" rx="5" fill="#f7f8f4" opacity=".22" />
        <path
          d="M334 70 C300 70 278 94 278 122 C278 158 334 202 334 202 C334 202 390 158 390 122 C390 94 368 70 334 70 Z"
          fill="#c8f53b"
          className="t3-pop"
        />
        <circle cx="334" cy="122" r="19" fill="#0c0e11" className="t3-pop" />
        <path d="M300 276 C324 296 352 302 382 286" fill="none" stroke="#0c0e11" strokeWidth="8" strokeLinecap="round" className="t3-draw" pathLength="1" />
      </svg>
    );
  }
  if (step === 2) {
    return (
      <svg viewBox="0 0 420 360" className="t3-art-svg" aria-hidden focusable="false">
        <rect x="46" y="86" width="112" height="190" rx="20" fill="#0c0e11" opacity=".25" />
        <rect x="112" y="62" width="112" height="214" rx="20" fill="#0c0e11" />
        <rect x="178" y="98" width="160" height="196" rx="22" fill="#c8f53b" className="t3-pop" />
        <rect x="136" y="96" width="64" height="10" rx="5" fill="#c8f53b" />
        <rect x="136" y="124" width="42" height="9" rx="4.5" fill="#f7f8f4" opacity=".35" />
        <rect x="136" y="196" width="64" height="10" rx="5" fill="#f7f8f4" opacity=".3" />
        <rect x="136" y="220" width="46" height="10" rx="5" fill="#f7f8f4" opacity=".2" />
        <rect x="202" y="132" width="70" height="11" rx="5.5" fill="#0c0e11" />
        <rect x="202" y="160" width="104" height="10" rx="5" fill="#0c0e11" opacity=".3" />
        <rect x="202" y="186" width="84" height="10" rx="5" fill="#0c0e11" opacity=".3" />
        <rect x="202" y="212" width="96" height="10" rx="5" fill="#0c0e11" opacity=".3" />
        <circle cx="308" cy="254" r="24" fill="#0c0e11" />
        <path d="M297 254 L305 262 L320 245" fill="none" stroke="#c8f53b" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 420 360" className="t3-art-svg" aria-hidden focusable="false">
      <circle cx="210" cy="184" r="102" fill="#c8f53b" className="t3-pop" />
      <path d="M64 184 H356" fill="none" stroke="#0c0e11" strokeWidth="12" strokeLinecap="round" className="t3-draw" pathLength="1" />
      <rect x="82" y="120" width="28" height="128" rx="10" fill="#0c0e11" />
      <rect x="120" y="96" width="30" height="176" rx="10" fill="#0c0e11" />
      <rect x="270" y="96" width="30" height="176" rx="10" fill="#0c0e11" />
      <rect x="310" y="120" width="28" height="128" rx="10" fill="#0c0e11" />
      <path d="M176 184 L200 208 L248 156" fill="none" stroke="#0c0e11" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" className="t3-draw" pathLength="1" />
    </svg>
  );
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const part = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export default function AfterJourney({
  programs,
  plans,
  onlinePayments,
}: {
  programs: Program[];
  plans: Plan[];
  onlinePayments: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [goalsHot, setGoalsHot] = useState(false);

  // D-045: the three goal photos are small (34-80 KB), but inside the pinned horizontal track the 2nd
  // and 3rd never enter the browser's lazy-load distance until they are already sliding into view, so
  // the cards showed as black boxes while the image fetched and decoded. Start loading all three a few
  // screens before the goals section arrives, so they are ready (and decoded) before the track moves.
  useEffect(() => {
    const sec = rootRef.current?.querySelector<HTMLElement>('#goals');
    if (!sec) return;
    if (!('IntersectionObserver' in window)) {
      setGoalsHot(true);
      return;
    }
    const warm = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setGoalsHot(true);
          warm.disconnect();
        }
      },
      { rootMargin: '300% 0px 300% 0px' },
    );
    warm.observe(sec);
    return () => warm.disconnect();
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!('IntersectionObserver' in window)) return;

    const host: HTMLElement = root;
    const inEls = Array.from(root.querySelectorAll<HTMLElement>('[data-in]'));
    const askRows = Array.from(root.querySelectorAll<HTMLElement>('.t3-ask-row'));
    const goalArticles = Array.from(root.querySelectorAll<HTMLElement>('.t3-goal'));
    // D-040: resolve every element once instead of querying the DOM on each animation frame.
    type Pin = {
      sec: HTMLElement;
      kind: string | undefined;
      img: HTMLElement | null;
      copy: HTMLElement | null;
      rows: HTMLElement[];
      tiles: HTMLElement[];
      overlay: HTMLElement | null;
      track: HTMLElement | null;
      arts: (HTMLElement | null)[];
      ctas: (HTMLElement | null)[];
      cards: HTMLElement[];
      count: HTMLElement | null;
    };
    const pin = (sec: HTMLElement): Pin => ({
      sec,
      kind: sec.dataset.pin,
      img: sec.querySelector<HTMLElement>('.t3-arrival-media img'),
      copy: sec.querySelector<HTMLElement>('.t3-arrival-copy'),
      rows: Array.from(sec.querySelectorAll<HTMLElement>('.t3-arrival-row')),
      tiles: Array.from(sec.querySelectorAll<HTMLElement>('.t3-gym-tile')),
      overlay: sec.querySelector<HTMLElement>('.t3-gym-overlay'),
      track: sec.querySelector<HTMLElement>('.t3-goals-track'),
      arts: goalArticles.map((a) => a.querySelector<HTMLElement>('.t3-goal-art')),
      ctas: goalArticles.map((a) => a.querySelector<HTMLElement>('.t3-goal-cta')),
      cards: Array.from(sec.querySelectorAll<HTMLElement>('.t3-train-card')),
      count: sec.querySelector<HTMLElement>('.t3-train-count'),
    });
    const pins = Array.from(root.querySelectorAll<HTMLElement>('[data-pin]')).map(pin);
    const goalsPin = pins.find((p) => p.kind === 'goals');
    const scenes = Array.from(root.querySelectorAll<HTMLElement>('.t3-scene')).map((sec) => ({
      sec,
      imgs: Array.from(sec.querySelectorAll<HTMLElement>('.t3-scene-img')),
    }));
    // Last written values for guarded writes (avoids re-dirtying layout for unchanged state).
    let lastCopyLive: boolean | null = null;
    let lastOverlayLive: boolean | null = null;
    let lastCount = '';
    const lastAskWt: (number | null)[] = askRows.map(() => null);
    const lastGoalWt: (number | null)[] = goalArticles.map(() => null);
    const lastCtaLive: (boolean | null)[] = goalArticles.map(() => null);
    /**
     * D-040: Saira Condensed ships as static 500–900 faces, so the browser already snaps every
     * requested weight to the next face up. Writing that same face value keeps the look identical
     * while avoiding a full text relayout on every scroll frame.
     */
    const faceFor = (wt: number) => Math.min(900, Math.ceil(wt / 100) * 100);
    let raf = 0;
    let active = false;
    /** Glide time constant (ms): the pinned scenes trail the native scroll slightly so wheel/touch steps ease in. */
    const GLIDE_MS = 55;
    let smoothY = 0;
    let lastT = 0;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) entry.target.classList.add('is-in');
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -7% 0px' },
    );
    inEls.forEach((el) => io.observe(el));

    function updateArrival(pin: Pin, p: number, small: boolean) {
      const sec = pin.sec;
      const e = ease(part(p, 0.06, 0.72));
      const top = (small ? 25 : 13) * (1 - e);
      const side = (small ? 12 : 36) * (1 - e);
      const bottom = (small ? 11 : 8) * (1 - e);
      const radius = 22 * (1 - e);
      sec.style.setProperty('--clip', `inset(${top.toFixed(2)}svh ${side.toFixed(2)}vw ${bottom.toFixed(2)}svh ${side.toFixed(2)}vw round ${radius.toFixed(1)}px)`);
      sec.style.setProperty('--shade', (0.14 + 0.74 * part(p, 0.38, 0.84)).toFixed(3));
      const c = ease(part(p, 0.56, 0.88));
      sec.style.setProperty('--copy-o', c.toFixed(3));
      sec.style.setProperty('--copy-y', `${((1 - c) * 46).toFixed(1)}px`);
      sec.style.setProperty('--cue-o', (1 - part(p, 0.02, 0.14)).toFixed(3));
      if (pin.img) {
        pin.img.style.transform = `translate3d(0, ${(-3 * part(p, 0, 0.82)).toFixed(2)}%, 0) scale(${(1.08 - 0.08 * e).toFixed(4)})`;
      }
      if (pin.copy) {
        const live = c > 0.5;
        if (lastCopyLive !== live) {
          lastCopyLive = live;
          pin.copy.style.pointerEvents = live ? 'auto' : 'none';
          (pin.copy as HTMLElement & { inert: boolean }).inert = !live;
        }
      }
      pin.rows.forEach((row, idx) => {
        // Long sweep: rows 1 and 3 run left, the outlined middle row runs right.
        // Start offsets keep every row covering the full stage width at every p.
        const rightward = idx === 1;
        const travel = small ? 76 : 88;
        const from = rightward ? (small ? -86 : -102) : idx === 0 ? (small ? -3 : -4) : small ? -18 : -24;
        const dx = from + (rightward ? 1 : -1) * part(p, 0, 0.92) * travel;
        row.style.transform = `translate3d(${dx.toFixed(2)}vw, 0, 0)`;
      });
    }

    function updateGym(pin: Pin, p: number, small: boolean) {
      const sec = pin.sec;
      const q = ease(part(p, small ? 0.08 : 0.2, small ? 0.7 : 0.72));
      pin.tiles.forEach((tile, i) => {
        const s = small ? MSCATTER[i % MSCATTER.length] : SCATTER[i % SCATTER.length];
        const rot = s.r * (1 - q);
        const from = small ? 0.74 : 0.64;
        const scale = from + (1 - from) * q;
        tile.style.transform = `translate3d(${(s.x * (1 - q)).toFixed(2)}vw, ${(s.y * (1 - q)).toFixed(2)}vh, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        tile.style.opacity = part(q, 0, small ? 0.06 : 0.1).toFixed(3);
      });
      const leadOut = part(p, 0.03, 0.32);
      sec.style.setProperty('--lead-o', (1 - leadOut).toFixed(3));
      sec.style.setProperty('--lead-y', `${(-38 * leadOut).toFixed(1)}px`);
      const w = ease(part(p, 0.58, 0.82));
      sec.style.setProperty('--word-o', w.toFixed(3));
      sec.style.setProperty('--word-s', (0.86 + 0.14 * w).toFixed(3));
      sec.style.setProperty('--word-y', `${((1 - w) * 34).toFixed(1)}px`);
      if (pin.overlay) {
        const live = w > 0.5;
        if (lastOverlayLive !== live) {
          lastOverlayLive = live;
          pin.overlay.style.pointerEvents = live ? 'auto' : 'none';
          (pin.overlay as HTMLElement & { inert: boolean }).inert = !live;
        }
      }
    }

    // D-040: the goals track used to read getBoundingClientRect() for every card after writing styles,
    // which forced several synchronous layouts per frame. Measure the track once (and on resize /
    // font load) and derive card centres from the known track offset instead.
    let goalsMax = 0;
    let goalsCenters: number[] = [];
    function measureGoals() {
      const track = goalsPin?.track;
      if (!track || !host.classList.contains('is-mo')) return;
      const tf = getComputedStyle(track).transform;
      const txNow = tf && tf !== 'none' ? new DOMMatrixReadOnly(tf).m41 : 0;
      goalsMax = Math.max(0, track.scrollWidth - window.innerWidth);
      goalsCenters = goalArticles.map((a) => {
        const r = a.getBoundingClientRect();
        return r.left + r.width / 2 - txNow;
      });
    }

    function updateGoals(pin: Pin, p: number, vw: number, small: boolean) {
      const sec = pin.sec;
      const track = pin.track;
      if (!track) return;
      const prog = ease(part(p, 0.06, 0.94));
      const tx = Number((-goalsMax * prog).toFixed(1));
      track.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`;
      const center = vw / 2;
      const ctaRange = vw * 0.6;
      for (let i = 0; i < goalArticles.length; i += 1) {
        const a = goalArticles[i];
        const c = (goalsCenters[i] ?? center) + tx;
        const dist = Math.min(1, Math.abs(c - center) / (vw * (small ? 0.82 : 0.56)));
        const near = 1 - dist;
        const wt = faceFor(Math.round(500 + 400 * Math.pow(near, 1.35)));
        if (lastGoalWt[i] !== wt) {
          lastGoalWt[i] = wt;
          a.style.setProperty('--wt', String(wt));
        }
        const art = pin.arts[i];
        if (art) art.style.transform = `translate3d(0, ${((1 - near) * (small ? 22 : 42)).toFixed(1)}px, 0) scale(${(small ? 0.94 + 0.06 * near : 0.9 + 0.1 * near).toFixed(3)})`;
        // Keep the visible article's CTA reachable by keyboard only once it is near the centre.
        const ctaNear = 1 - Math.min(1, Math.abs(c - center) / ctaRange);
        const live = ctaNear > 0.25;
        const cta = pin.ctas[i];
        if (cta && lastCtaLive[i] !== live) {
          lastCtaLive[i] = live;
          cta.style.pointerEvents = live ? 'auto' : 'none';
          (cta as HTMLElement & { inert: boolean }).inert = !live;
        }
      }
      sec.style.setProperty('--goals-line', prog.toFixed(3));
    }

    function updateTrain(pin: Pin, p: number, small: boolean) {
      const n = pin.cards.length;
      if (!n) return;
      const spacing = small ? 72 : 70;
      pin.cards.forEach((card, i) => {
        const y = (p * (n - 1) - i) * spacing;
        const dir = i % 2 === 0 ? -1 : 1;
        const x = dir * (small ? 5 : 17) * (0.55 + 0.45 * part(p, 0.02, 0.98));
        const rot = dir * (small ? 2.4 : 4.2);
        const near = clamp(1.14 - Math.abs(y) / 96);
        const scale = 1 - Math.min(0.1, Math.abs(y) / 900);
        card.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(2)}vw, ${y.toFixed(2)}vh, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        card.style.opacity = near.toFixed(3);
      });
      if (pin.count) {
        const idx = Math.min(n, Math.max(1, Math.round(p * (n - 1)) + 1));
        const label = `${String(idx).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
        if (label !== lastCount) {
          lastCount = label;
          pin.count.textContent = label;
        }
      }
    }

    function update() {
      raf = 0;
      if (!active) return;
      const now = performance.now();
      // Use the real frame time (capped) so the glide still settles on time when a frame is slow;
      // the old 16.7ms fallback after a >120ms frame stretched the glide over extra frames.
      const dt = lastT ? Math.min(250, Math.max(0, now - lastT)) : 16.7;
      lastT = now;
      const y = window.scrollY;
      const gap = y - smoothY;
      if (Math.abs(gap) < 0.3) smoothY = y;
      else smoothY += gap * (1 - Math.exp(-dt / GLIDE_MS));
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const small = vw <= 760;
      // Where the real scroll is relative to the gliding one: section progress is read at smoothY.
      const shift = smoothY - y;

      // Read phase (D-040): collect every measurement first, then do all style writes below.
      // Reading a rect after writing styles in the same frame forces a synchronous layout,
      // which was the main source of stutter in the goals / ask sections.
      const pinFrames: { pin: Pin; p: number }[] = [];
      for (const pinItem of pins) {
        const r = pinItem.sec.getBoundingClientRect();
        const top = r.top - shift;
        const bottom = top + r.height;
        if (bottom < -vh * 0.3 || top > vh * 1.3) continue;
        const total = Math.max(1, r.height - vh);
        pinFrames.push({ pin: pinItem, p: clamp(-top / total) });
      }
      const askFrames: { i: number; wt: number }[] = [];
      for (let i = 0; i < askRows.length; i += 1) {
        const r = askRows[i].getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) continue;
        const c = r.top + r.height / 2;
        const near = clamp(1 - Math.abs(c - vh / 2) / (vh * 0.62));
        askFrames.push({ i, wt: faceFor(Math.round(500 + 400 * Math.pow(near, 1.2))) });
      }
      const sceneFrames: { imgs: HTMLElement[]; q: number }[] = [];
      for (const scene of scenes) {
        const r = scene.sec.getBoundingClientRect();
        const center = r.top + r.height / 2;
        sceneFrames.push({ imgs: scene.imgs, q: clamp((center - vh / 2) / (vh + r.height)) });
      }

      // Write phase.
      for (const { pin: pinItem, p } of pinFrames) {
        if (pinItem.kind === 'arrival') updateArrival(pinItem, p, small);
        else if (pinItem.kind === 'gym') updateGym(pinItem, p, small);
        else if (pinItem.kind === 'goals') updateGoals(pinItem, p, vw, small);
        else if (pinItem.kind === 'train') updateTrain(pinItem, p, small);
      }
      for (const a of askFrames) {
        if (lastAskWt[a.i] === a.wt) continue;
        lastAskWt[a.i] = a.wt;
        askRows[a.i].style.setProperty('--wt', String(a.wt));
      }
      for (const s of sceneFrames) {
        const t = `translate3d(0, ${((s.q - 0.5) * 14).toFixed(2)}%, 0) scale(1.14)`;
        for (const img of s.imgs) img.style.transform = t;
      }
      // Keep gliding until the smoothed scroll has caught up with the real one.
      if (smoothY !== y) raf = window.requestAnimationFrame(update);
      else lastT = 0;
    }

    /** Undo every script-driven state so reduced-motion / cleanup shows static, focusable content. */
    function resetMotion() {
      pins.forEach((p) => p.sec.removeAttribute('style'));
      host
        .querySelectorAll<HTMLElement>(
          '.t3-arrival-media img, .t3-arrival-row, .t3-gym-tile, .t3-goal-art, .t3-goals-track, .t3-train-card, .t3-scene-img',
        )
        .forEach((el) => {
          el.style.transform = '';
          el.style.opacity = '';
        });
      const copy = host.querySelector<HTMLElement>('.t3-arrival-copy');
      if (copy) {
        copy.style.pointerEvents = '';
        (copy as HTMLElement & { inert: boolean }).inert = false;
      }
      const overlay = host.querySelector<HTMLElement>('.t3-gym-overlay');
      if (overlay) {
        overlay.style.pointerEvents = '';
        (overlay as HTMLElement & { inert: boolean }).inert = false;
      }
      goalArticles.forEach((a) => {
        a.style.removeProperty('--wt');
        const cta = a.querySelector<HTMLElement>('.t3-goal-cta');
        if (cta) {
          cta.style.pointerEvents = '';
          (cta as HTMLElement & { inert: boolean }).inert = false;
        }
      });
      askRows.forEach((row) => row.style.removeProperty('--wt'));
      lastCopyLive = null;
      lastOverlayLive = null;
      lastCount = '';
      lastAskWt.fill(null);
      lastGoalWt.fill(null);
      lastCtaLive.fill(null);
      goalsMax = 0;
      goalsCenters = [];
    }

    const request = () => {
      if (!active || raf) return;
      raf = window.requestAnimationFrame(update);
    };
    const enableMotion = () => {
      active = true;
      smoothY = window.scrollY;
      lastT = 0;
      root.classList.add('is-mo');
      measureGoals();
      request();
    };
    const onResize = () => {
      smoothY = window.scrollY;
      lastT = 0;
      measureGoals();
      request();
    };
    const onMotionChange = () => {
      if (mq.matches) {
        active = false;
        if (raf) window.cancelAnimationFrame(raf);
        raf = 0;
        root.classList.remove('is-mo');
        resetMotion();
      } else {
        enableMotion();
      }
    };

    let disposed = false;
    // webfonts can settle after the first paint: re-measure the goals track once they do
    document.fonts?.ready?.then(() => {
      if (disposed || !active) return;
      measureGoals();
      request();
    });

    if (!mq.matches) enableMotion();
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', onResize);
    mq.addEventListener?.('change', onMotionChange);

    return () => {
      disposed = true;
      active = false;
      if (raf) window.cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', onResize);
      mq.removeEventListener?.('change', onMotionChange);
      root.classList.remove('is-mo');
      resetMotion();
    };
  }, []);

  const waTraining = waLink('Hi Club T3 GYM, I want to ask about training and membership.');
  const waPlans = waLink('Hi Club T3 GYM, I want to join. Please share the next steps.');

  return (
    <div ref={rootRef} className="t3-root">
      {/* ── Ribbon ───────────────────────────────────────────────────── */}
      <div className="t3-ribbon" aria-hidden="true">
        <div className="t3-ribbon-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="t3-ribbon-group">
              {TICKER.map((t) => (
                <span key={`${copy}-${t}`} className="t3-ribbon-item">
                  {t}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── Arrival: photo window opens as you scroll ────────────────── */}
      <section id="explore" className="t3-arrival" data-pin="arrival" aria-labelledby="arrival-title" data-guide-id="home-explore">
        <div className="t3-arrival-stage">
          <div className="t3-arrival-rows" aria-hidden="true">
            {[0, 1, 2].map((row) => (
              <div key={row} className={`t3-arrival-row t3-arrival-row-${row + 1}`}>
                <span>TRAIN.</span>
                <span>TRANSFORM.</span>
                <span>THRIVE.</span>
                <span>TRAIN.</span>
                <span>TRANSFORM.</span>
              </div>
            ))}
          </div>
          <figure className="t3-arrival-media">
            <img
              src="/images/gallery/strength-zone.webp"
              alt="In-house 3D reconstruction of the squat rack and lifting platform on Club T3 GYM's strength floor."
              width={1600}
              height={1000}
              fetchPriority="high"
              decoding="async"
            />
            <div className="t3-arrival-shade" aria-hidden="true" />
          </figure>
          <div className="t3-arrival-copy">
            <p className="t3-kicker">2nd floor · Shree Mansion · Sector 4</p>
            <h2 id="arrival-title" className="t3-arrival-title">
              Not just a gym.
              <br />
              <span>A full-floor training studio.</span>
            </h2>
            <p className="t3-arrival-text">
              Above Kisna Jewellers at City Centre, Club T3 GYM brings strength, cardio, functional turf and a studio floor
              together on one level — with a straightforward walk-in, trial and enquiry process.
            </p>
            <div className="t3-actions">
              <Link href="/trial" className="t3-btn t3-btn-volt">
                Book a free trial <ArrowRight size={17} aria-hidden />
              </Link>
              <Link href="#floor" className="t3-btn t3-btn-ghost">
                Explore the floor <ArrowRight size={17} aria-hidden />
              </Link>
            </div>
            <div className="t3-arrival-meta">
              <StatusPill />
              <span>
                <Clock size={13} aria-hidden /> Mon–Sat · 6:00 AM – 9:30 PM
              </span>
              <span>
                <MapPin size={13} aria-hidden /> Sector 4, Bokaro
              </span>
            </div>
          </div>
          <div className="t3-scroll-cue" aria-hidden="true">
            <span>Scroll to open</span>
            <span className="t3-scroll-cue-line" />
          </div>
        </div>
      </section>

      {/* ── The floor: scattered photos converge into a collage ──────── */}
      <section id="floor" className="t3-gym" data-pin="gym" aria-labelledby="gym-title" data-guide-id="home-floor">
        <div className="t3-gym-stage">
          <div className="t3-gym-lead">
            <p className="t3-kicker">The floor</p>
            <h2 id="gym-title" className="t3-h2">
              One level.
              <br />
              <span>Every corner.</span>
            </h2>
            <p className="t3-lead">
              Strength on the wood-floor side, cardio on rubber, a turf lane straight through the centre and a studio with the
              chandelier. Keep scrolling and watch the floor come together.
            </p>
          </div>

          <div className="t3-gym-collage">
            {FLOOR_TILES.map((t) => (
              <figure key={t.img} className="t3-gym-tile">
                <img src={t.img} alt={t.alt} width={640} height={480} loading="lazy" decoding="async" />
              </figure>
            ))}
          </div>

          <div className="t3-gym-overlay">
            <p className="t3-gym-word" aria-hidden="true">
              CLUB <em>T3</em> GYM
            </p>
            <div className="t3-gym-overlay-row">
              <p>Unisex · air-conditioned · 2nd floor, Shree Mansion</p>
              <a href={SITE.mapsDirections} target="_blank" rel="noopener noreferrer" className="t3-btn t3-btn-volt">
                <MapPin size={17} aria-hidden /> Get directions
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Goals: horizontal track + progress rail ──────────────────── */}
      <section id="goals" className="t3-goals" data-pin="goals" aria-labelledby="goals-title" data-guide-id="home-goals">
        <div className="t3-goals-stage">
          <header className="t3-goals-head">
            <p className="t3-kicker">Start with a goal</p>
            <h2 id="goals-title" className="t3-h2">
              What brings <span>you in?</span>
            </h2>
          </header>

          <div className="t3-goals-viewport">
            <div className="t3-goals-track">
              {GOALS.map((g, i) => (
                <article key={g.word} className="t3-goal" data-i={i}>
                  <div className="t3-goal-text">
                    <span className="t3-goal-label">{g.label}</span>
                    <h3 className="t3-goal-word">{g.word}</h3>
                    <p>{g.copy}</p>
                    <Link href={g.href} className="t3-goal-cta">
                      {g.cta} <ArrowRight size={18} aria-hidden />
                    </Link>
                  </div>
                  <figure className="t3-goal-art">
                    <img
                      src={g.img}
                      alt={g.alt}
                      width={1400}
                      height={874}
                      loading={goalsHot ? 'eager' : 'lazy'}
                      fetchPriority={goalsHot && i === 0 ? 'high' : 'low'}
                      decoding="async"
                    />
                    <figcaption>
                      {String(i + 1).padStart(2, '0')} / {String(GOALS.length).padStart(2, '0')} · Representative image
                    </figcaption>
                  </figure>
                </article>
              ))}
            </div>
          </div>

          <div className="t3-goals-foot" aria-hidden="true">
            <div className="t3-goals-progress">
              <span style={{ transform: 'scaleX(var(--goals-line, 0))' }} />
            </div>
            <p className="t3-goals-hint">
              <span>Keep scrolling</span>
              <span>3 goals · one floor</span>
            </p>
          </div>
        </div>
      </section>

      {/* ── How it works: paper section with sticky stacked cards ────── */}
      <section id="how" className="t3-how" aria-labelledby="how-title" data-guide-id="home-how">
        <div className="t3-shell">
          <header className="t3-how-head t3-rise" data-in>
            <p className="t3-kicker t3-kicker-dark">How it works</p>
            <h2 id="how-title" className="t3-h2">
              From first message
              <br />
              to <span>first session.</span>
            </h2>
            <p className="t3-lead t3-lead-dark">
              Four simple steps. No long forms, no confusing packages — the gym team confirms timings, trial slots and plan
              details directly with you.
            </p>
          </header>

          <ol className="t3-stack">
            {STEPS.map((s, i) => (
              <li key={s.n} className="t3-stack-item" style={{ '--i': i } as CSSProperties}>
                <article className="t3-step" data-in>
                  <div className="t3-step-text">
                    <span className="t3-step-num">{s.n}</span>
                    <h3>{s.title}</h3>
                    <p>{s.copy}</p>
                  </div>
                  <div className="t3-step-art">
                    <StepArt step={i} />
                  </div>
                </article>
              </li>
            ))}
          </ol>

          <div className="t3-how-cta t3-rise" data-in>
            <p>Ready when you are. Walk in during gym hours or send a quick enquiry.</p>
            <div className="t3-actions">
              <Link href="/join" className="t3-btn t3-btn-dark">
                Send an enquiry <ArrowRight size={16} aria-hidden />
              </Link>
              <a href={waTraining} target="_blank" rel="noopener noreferrer" className="t3-btn t3-btn-outline-dark">
                <MessageCircle size={16} aria-hidden /> WhatsApp the gym
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── What we train: programs flying past a giant word ─────────── */}
      <section id="programs" className="t3-train" data-pin="train" aria-labelledby="train-title" data-guide-id="home-programs">
        <div className="t3-train-stage">
          <div className="t3-train-bg" aria-hidden="true" />
          <header className="t3-train-head">
            <p className="t3-kicker">What we train</p>
            <p className="t3-train-count" aria-hidden="true">
              01 / {String(Math.min(5, programs.length)).padStart(2, '0')}
            </p>
          </header>
          <h2 id="train-title" className="t3-train-title">
            Train<span>.</span>
          </h2>

          <div className="t3-train-deck">
            {programs.slice(0, 5).map((p, i) => (
              <article key={p.slug} className="t3-train-card" data-i={i}>
                <div className="t3-train-card-top">
                  <span className="t3-train-cat">{p.category}</span>
                  <span className="t3-train-index">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3>{p.title}</h3>
                <p>{p.summary}</p>
                <div className="t3-train-card-foot">
                  {p.visibility === 'enquiry_only' ? (
                    <span className="t3-train-pill t3-train-pill-warm">Enquiry only</span>
                  ) : (
                    <span className="t3-train-pill">On the floor</span>
                  )}
                  {i === 4 ? (
                    <Link href="/programs" className="t3-goal-cta t3-goal-cta-strong" tabIndex={-1}>
                      All programs <ArrowRight size={17} aria-hidden />
                    </Link>
                  ) : (
                    <span className="t3-train-tag">Ask the desk for a walkthrough</span>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="t3-train-foot">
            <p>
              <ShieldCheck size={15} aria-hidden /> Yoga &amp; personal training are enquiry-only.
            </p>
            <div className="t3-train-links">
              <Link href="/programs" className="t3-btn t3-btn-volt">
                All programs <ArrowRight size={16} aria-hidden />
              </Link>
              <a href={waPlans} target="_blank" rel="noopener noreferrer" className="t3-btn t3-btn-ghost">
                <MessageCircle size={16} aria-hidden /> Ask on WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Ask us about: long rows, heavy on focus, volt sweep ──────── */}
      <section id="ask" className="t3-ask" aria-labelledby="ask-title" data-guide-id="home-ask">
        <div className="t3-shell">
          <header className="t3-ask-head t3-rise" data-in>
            <p className="t3-kicker">Ask us about</p>
            <h2 id="ask-title" className="t3-h2">
              Everything on the floor,
              <br />
              <span>in plain words.</span>
            </h2>
          </header>
          <ul className="t3-ask-list">
            {ASK_ITEMS.map((item, i) => (
              <li key={item.title} className="t3-ask-row">
                {item.external ? (
                  <a href={item.href} target="_blank" rel="noopener noreferrer" className="t3-ask-link">
                    <span className="t3-ask-num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="t3-ask-title">{item.title}</span>
                    <span className="t3-ask-hint">{item.hint}</span>
                    <span className="t3-ask-arrow" aria-hidden="true">
                      <ArrowUpRight size={20} />
                    </span>
                  </a>
                ) : (
                  <Link href={item.href} className="t3-ask-link">
                    <span className="t3-ask-num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="t3-ask-title">{item.title}</span>
                    <span className="t3-ask-hint">{item.hint}</span>
                    <span className="t3-ask-arrow" aria-hidden="true">
                      <ArrowUpRight size={20} />
                    </span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Membership ───────────────────────────────────────────────── */}
      <section id="plans" className="t3-plans" aria-labelledby="plans-title" data-guide-id="home-plans">
        <div className="t3-plans-glow" aria-hidden="true" />
        <div className="t3-shell">
          <div className="t3-plans-head t3-rise" data-in>
            <div>
              <p className="t3-kicker">Membership</p>
              <h2 id="plans-title" className="t3-h2">
                Pick your plan.
                <br />
                <span>Start training.</span>
              </h2>
            </div>
            <div className="t3-plans-side">
              <p className="t3-lead">
                Three straightforward memberships, every one with full access to the floor. Train month to month, or commit
                for longer and bring your monthly cost down.
              </p>
              <div className="t3-actions">
                <Link href="/membership" className="t3-btn t3-btn-volt">
                  Compare plans <ArrowRight size={16} aria-hidden />
                </Link>
                <a href={waPlans} target="_blank" rel="noopener noreferrer" className="t3-btn t3-btn-ghost">
                  <MessageCircle size={16} aria-hidden /> Ask on WhatsApp
                </a>
              </div>
            </div>
          </div>

          <div className="t3-plan-marquee" aria-hidden="true">
            <div className="t3-plan-marquee-track">
              {[0, 1].map((copy) => (
                <div key={copy} className="t3-plan-marquee-group">
                  {['Ignite', 'Momentum', 'Elite', 'Full-floor access', 'Train. Transform. Thrive.'].map((word) => (
                    <span key={`${copy}-${word}`}>
                      {word} <i>✦</i>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="t3-plans-grid t3-rise" data-in>
            {plans.length > 0 ? (
              <PlanGrid plans={plans} onlinePayments={onlinePayments} />
            ) : (
              <div className="card relative overflow-hidden p-6 md:p-8">
                <p className="kicker">Plans</p>
                <h3 className="display-italic mt-3 text-[2rem] text-paper sm:text-3xl md:text-4xl">Join the floor today.</h3>
                <p className="mt-3 text-sm leading-relaxed text-muted md:text-base">
                  Message the gym on WhatsApp or visit the desk and the team will help you pick the right plan.
                </p>
                <div className="relative mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3 md:mt-6">
                  <a href={waPlans} target="_blank" rel="noopener noreferrer" className="btn btn-volt px-5 py-2.5 text-sm">
                    <MessageCircle size={16} aria-hidden /> WhatsApp the gym
                  </a>
                  <a href={SITE.phoneTel} className="btn btn-ghost px-5 py-2.5 text-sm">
                    <Phone size={16} aria-hidden /> Call the gym
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── FAQ: light paper, native details ─────────────────────────── */}
      <section id="faq" className="t3-faqsec" aria-labelledby="faq-title" data-guide-id="home-faq">
        <div className="t3-shell t3-faq-grid">
          <div className="t3-faq-intro t3-rise" data-in>
            <p className="t3-kicker t3-kicker-dark">Good to know</p>
            <h2 id="faq-title" className="t3-h2">
              Questions,
              <br />
              <span>answered.</span>
            </h2>
            <p className="t3-lead t3-lead-dark">
              Still unsure about something? Call or WhatsApp the gym — the team answers during opening hours.
            </p>
            <div className="t3-actions">
              <a href={SITE.phoneTel} className="t3-btn t3-btn-dark">
                <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
              </a>
              <Link href="/contact" className="t3-btn t3-btn-outline-dark">
                Contact us <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </div>
          <div className="t3-faq-list t3-rise" data-in>
            {FAQS.map((f, i) => (
              <details key={f.q} name="home-faq" className="t3-faq-item" open={i === 0}>
                <summary>
                  <span>{f.q}</span>
                  <span className="t3-faq-plus" aria-hidden="true" />
                </summary>
                <div className="t3-faq-a">
                  <p>{f.a}</p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Closing CTA + fitted wordmark ────────────────────────────── */}
      <section className="t3-close" aria-labelledby="close-title" data-guide-id="home-close">
        <div className="t3-shell t3-close-inner t3-rise" data-in>
          <p className="t3-kicker">Club T3 GYM · Sector 4, Bokaro</p>
          <h2 id="close-title" className="t3-close-title">
            Your first session <span>starts here.</span>
          </h2>
          <p className="t3-close-copy">
            Call, WhatsApp or send an enquiry. The gym team will help you pick a plan and confirm timings and trial slots with
            you.
          </p>
          <div className="t3-actions">
            <Link href="/trial" className="t3-btn t3-btn-volt">
              Book a free trial <ArrowRight size={17} aria-hidden />
            </Link>
            <a href={SITE.phoneTel} className="t3-btn t3-btn-ghost">
              <Phone size={17} aria-hidden /> {SITE.phoneDisplay}
            </a>
            <a href={waTraining} target="_blank" rel="noopener noreferrer" className="t3-btn t3-btn-ghost">
              <MessageCircle size={17} aria-hidden /> WhatsApp
            </a>
          </div>
        </div>
        <div className="t3-wordmark" aria-hidden="true">
          <span>CLUB</span>
          <span className="t3-wordmark-t3">T3</span>
          <span className="t3-wordmark-gym">GYM</span>
        </div>
      </section>
    </div>
  );
}
