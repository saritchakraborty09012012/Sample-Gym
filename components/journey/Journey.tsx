'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronsRight,
  Compass,
  Loader2,
  Map as MapIcon,
  Moon,
  Move,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { JOURNEY } from '@/lib/site';
import JourneyFallback from './JourneyFallback';
import type { WarmGroup } from './modelPrefetch';
import { prefetchJourneyModels } from './modelPrefetch';
import {
  EXPLORE_ZONES,
  HOTSPOTS,
  STAGE_THRESHOLDS,
  chapterForProgress,
  chapterStartProgress,
  diveAmount,
  flashOpacity,
  skyAmount,
  SKY_FADE_END,
  SKY_FADE_START,
  type ZoneId,
} from './journeyData';

const JourneyCanvas = dynamic(() => import('./JourneyCanvas'), {
  ssr: false,
  loading: () => null,
});

type Mode = 'pending' | '3d' | 'fallback';

type AudioBag = {
  ctx: AudioContext;
  gain: GainNode;
  filter: BiquadFilterNode;
  src: AudioBufferSourceNode;
};

const ZONE_ORDER: ZoneId[] = ['entry', 'turf', 'strength', 'cardio', 'studio', 'signage'];
const TOTAL = String(JOURNEY.length).padStart(2, '0');

export default function Journey() {
  const sectionRef = useRef<HTMLElement>(null);
  const progressRef = useRef(0);
  const lookRef = useRef({ x: 0, y: 0 });
  const draggingRef = useRef(false);
  const dragStart = useRef({ x: 0, y: 0, lx: 0, ly: 0 });
  const chapterIdxRef = useRef(0);
  const stageRef = useRef(0);
  const exploreRef = useRef(false);
  const soundRef = useRef(false);
  const lastSample = useRef({ p: 0, t: 0 });
  const audioRef = useRef<AudioBag | null>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<Mode>('pending');
  const [fallbackReason, setFallbackReason] = useState<string>('');
  const [inView, setInView] = useState(true);
  const [tier, setTier] = useState<'high' | 'low'>('high');
  const [ready, setReady] = useState(false);
  const [baseReady, setBaseReady] = useState(false);
  const [equipReady, setEquipReady] = useState(false);
  // background warm-up (D-039): which model groups are already decoded and cached before their scroll stage
  const [warm, setWarm] = useState<Record<WarmGroup, boolean>>({ mansion: false, stairs: false, base: false, equip: false });
  const [loadingNote, setLoadingNote] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [chapterIdx, setChapterIdx] = useState(0);
  const [stage, setStage] = useState(0);
  const [explore, setExplore] = useState(false);
  const [zone, setZone] = useState<ZoneId>('turf');
  const [night, setNight] = useState(false);
  const [sound, setSound] = useState(false);
  const [hotspot, setHotspot] = useState<string | null>(null);

  const chapter = JOURNEY[chapterIdx];
  const heading = chapter.title || chapter.name;

  /* capability detection after mount (keeps SSR output as a stable poster) */
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mobile = window.matchMedia('(max-width: 1023px)').matches;
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    const saveData = Boolean(nav.connection?.saveData);
    let webgl = false;
    try {
      const c = document.createElement('canvas');
      webgl = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      webgl = false;
    }
    // Phones get the high-quality tier (sharp DPR + antialiasing). Only low-memory / few-core
    // handhelds fall back to the lighter tier so the 3D journey stays smooth.
    const cores = nav.hardwareConcurrency ?? 8;
    const memory = nav.deviceMemory ?? 8;
    const weakHandheld = mobile && (cores <= 4 || memory <= 4);
    setTier(weakHandheld ? 'low' : 'high');
    if (reduce) {
      setFallbackReason('Showing the static story because "reduce motion" is enabled on your device.');
      setMode('fallback');
    } else if (!webgl) {
      setFallbackReason('Showing the static story because 3D graphics are not available in this browser.');
      setMode('fallback');
    } else if (saveData) {
      setFallbackReason('Showing the static story to save data.');
      setMode('fallback');
    } else {
      setMode('3d');
      // D-039: start streaming the story-order model queue right now, while the three.js chunk is still loading.
      prefetchJourneyModels();
    }
  }, []);

  const onReady = useCallback(() => {
    setReady(true);
    setHint(true);
  }, []);
  const onFatal = useCallback(() => {
    setFallbackReason('The 3D scene could not start on this device, so here is the static story.');
    setMode('fallback');
  }, []);
  const onBaseReady = useCallback(() => setBaseReady(true), []);
  const onEquipReady = useCallback(() => setEquipReady(true), []);
  const onWarm = useCallback((group: WarmGroup) => {
    setWarm((w) => (w[group] ? w : { ...w, [group]: true }));
  }, []);
  // explore can be opened before the journey has streamed the interior, so the floor has its own loading state
  const interiorReady = (baseReady && equipReady) || (warm.base && warm.equip);

  /* the "drag to look around" hint is transient on touch screens */
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => setHint(false), 5600);
    return () => window.clearTimeout(t);
  }, [ready]);

  /* D-040: pause the WebGL loop while the journey section is out of view.
     Without this the canvas kept drawing the full scene every frame (~11k draw calls/s at DPR 2)
     behind the post-3D home sections, starving the scroll-driven text motion there. */
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  /* keep refs in sync with state */
  useEffect(() => {
    exploreRef.current = explore;
  }, [explore]);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  /* scroll → progress + DOM overlays (no react re-render per frame) */
  useEffect(() => {
    if (mode !== '3d') return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = sectionRef.current;
      if (!el) return;
      const dist = Math.max(1, el.offsetHeight - window.innerHeight);
      const top = el.getBoundingClientRect().top;
      const p = Math.min(1, Math.max(0, -top / dist));
      progressRef.current = p;

      const idx = chapterForProgress(p);
      if (idx !== chapterIdxRef.current) {
        chapterIdxRef.current = idx;
        setChapterIdx(idx);
        setHotspot(null);
        if (!exploreRef.current) {
          lookRef.current.x = 0;
          lookRef.current.y = 0;
        }
      }
      let st = 0;
      for (let i = 0; i < STAGE_THRESHOLDS.length; i += 1) {
        if (p >= STAGE_THRESHOLDS[i]) st = i;
      }
      if (st > stageRef.current) {
        stageRef.current = st;
        setStage(st);
      }
      // explore mode overrides the scroll camera: hide flight-only overlays so they never sit on top of the floor view
      if (flashRef.current) flashRef.current.style.opacity = (exploreRef.current ? 0 : flashOpacity(p)).toFixed(3);

      // D-039: never cross-fade to an empty dark canvas. Until the model group for the current stage has
      // finished warming, the night-sky photo stays at full opacity as the backdrop (with a loading pill
      // saying what is opening) and cuts/dissolves to the decoded 3D scene as soon as that group is warm.
      // Boundaries match the layers in JourneyCanvas: mansion 0.22–0.452 (D-041: opens as the sky starts
      // fading), stairs 0.438–0.598 (takes over at 0.452 when the mansion hides), interior from 0.592.
      const sceneWarm = 0.592 <= p ? interiorReady : 0.452 <= p ? warm.stairs : warm.mansion;
      let holdSky = false;
      if (exploreRef.current) holdSky = !interiorReady;
      else if (p >= SKY_FADE_START) holdSky = !sceneWarm;

      if (skyRef.current) {
        const a = holdSky ? 1 : exploreRef.current ? 0 : skyAmount(p);
        const s = skyRef.current.style;
        s.opacity = a.toFixed(3);
        s.visibility = a > 0.002 ? 'visible' : 'hidden';
        if (a > 0.002) {
          // slow push-in through the cloud deck so the night-flight photo reacts to scroll
          const t = Math.min(1, p / SKY_FADE_END);
          const e = t * t * (3 - 2 * t);
          s.transform = `scale(${(1.04 + 0.15 * e).toFixed(4)}) translate3d(${(Math.sin(t * Math.PI) * -1.4).toFixed(2)}%, ${(1.2 - 2.8 * e).toFixed(2)}%, 0)`;
        }
      }

      // loading pill copy: what the visitor is waiting for (null = nothing pending, pill hidden)
      let note: string | null = null;
      if (exploreRef.current) {
        if (!interiorReady) note = 'Opening the floor…';
      } else if (p >= 0.592) {
        if (!interiorReady) note = 'Opening the gym floor…';
      } else if (p >= 0.452) {
        if (!warm.stairs) note = 'Opening the stairs…';
      } else if (p >= SKY_FADE_START) {
        if (!warm.mansion) note = 'Opening Shree Mansion…';
      }
      setLoadingNote((prev) => (prev === note ? prev : note));

      if (speedRef.current) speedRef.current.style.opacity = (exploreRef.current ? 0 : diveAmount(p) * 0.55).toFixed(3);
      if (barRef.current) barRef.current.style.transform = `scaleX(${p.toFixed(4)})`;

      // synthesized wind audio (off by default) follows scroll speed
      const now = performance.now();
      const dt = Math.max(16, now - lastSample.current.t);
      const speed = Math.min(1, Math.abs(p - lastSample.current.p) / (dt / 1000) / 0.8);
      lastSample.current = { p, t: now };
      const bag = audioRef.current;
      if (bag && soundRef.current) {
        const t = bag.ctx.currentTime;
        bag.gain.gain.setTargetAtTime(0.012 + speed * 0.11, t, 0.14);
        bag.filter.frequency.setTargetAtTime(240 + speed * 2600, t, 0.14);
      }
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [mode, explore, warm, interiorReady]);

  useEffect(() => {
    return () => {
      try {
        audioRef.current?.ctx.close();
      } catch {
        /* noop */
      }
      audioRef.current = null;
    };
  }, []);

  function toggleSound() {
    if (sound) {
      try {
        audioRef.current?.ctx.close();
      } catch {
        /* noop */
      }
      audioRef.current = null;
      setSound(false);
      return;
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
      audioRef.current = { ctx, gain, filter, src };
      setSound(true);
    } catch {
      setSound(false);
    }
  }

  function toggleExplore() {
    const next = !explore;
    setExplore(next);
    setHotspot(null);
    setHint(false);
    lookRef.current.x = 0;
    lookRef.current.y = 0;
    setZone('turf');
  }

  function jumpToChapter(i: number) {
    const el = sectionRef.current;
    if (!el) return;
    const dist = Math.max(1, el.offsetHeight - window.innerHeight);
    const top = el.getBoundingClientRect().top + window.scrollY + chapterStartProgress(i) * dist + 8;
    window.scrollTo({ top, behavior: 'smooth' });
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    setHint(false);
    draggingRef.current = true;
    dragStart.current = { x: e.clientX, y: e.clientY, lx: lookRef.current.x, ly: lookRef.current.y };
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    lookRef.current.x = Math.max(-1.1, Math.min(1.1, dragStart.current.lx + dx * 0.0032));
    lookRef.current.y = Math.max(-0.5, Math.min(0.55, dragStart.current.ly + dy * 0.0026));
  }
  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    draggingRef.current = false;
    (e.currentTarget as HTMLDivElement).releasePointerCapture?.(e.pointerId);
  }

  if (mode === 'fallback') return <JourneyFallback reason={fallbackReason} />;

  const chapterNum = String(chapterIdx + 1).padStart(2, '0');
  const activeHotspots = chapter.id === 'strength' || chapter.id === 'cardio' ? HOTSPOTS[chapter.id] : null;
  const activeHotspotInfo = activeHotspots?.find((h) => h.id === hotspot) || null;
  const titleClass =
    'display-italic mt-2 text-[2.45rem] leading-[0.9] text-paper drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)] sm:text-5xl lg:text-7xl';

  return (
    <section ref={sectionRef} id="journey" aria-label="Club T3 GYM 3D journey" className="relative h-[950vh] md:h-[1250vh]" data-guide-id="home-journey">
      <div
        className="sticky top-0 h-[100svh] w-full overflow-hidden bg-ink"
        data-guide-id="home-journey-stage"
        data-warm={(['mansion', 'stairs', 'base', 'equip'] as const).filter((k) => warm[k]).join(' ')}
      >
        {/* poster sits underneath while the WebGL canvas streams in */}
        <img
          src="/images/journey-poster.webp"
          alt=""
          aria-hidden
          width={1600}
          height={1000}
          className={clsx('absolute inset-0 h-full w-full object-cover transition-opacity duration-700', ready ? 'opacity-0' : 'opacity-100')}
        />
        {mode === 'pending' ? (
          <div className="absolute inset-0 z-[16] flex items-end bg-gradient-to-t from-ink via-ink/40 to-transparent p-4 pb-[calc(var(--action-bar-h)+16px)] md:p-10 lg:pb-10">
            <div>
              <p className="kicker">Sector 4, Bokaro</p>
              <p className="display-italic mt-2 text-[2.7rem] text-paper sm:text-7xl">CLUB T3 GYM</p>
              <p className="mt-2 text-sm text-paper/80">Preparing the 3D journey…</p>
            </div>
          </div>
        ) : null}

        {mode === '3d' ? (
          <div
            className={clsx(
              'absolute inset-0 z-0 transition-opacity duration-700',
              ready ? 'opacity-100' : 'opacity-0',
              'cursor-grab active:cursor-grabbing',
            )}
            style={{ touchAction: 'pan-y' }}
          >
            <JourneyCanvas
              active={inView}
              progressRef={progressRef}
              lookRef={lookRef}
              draggingRef={draggingRef}
              stage={stage}
              explore={explore}
              zone={zone}
              night={night}
              tier={tier}
              onReady={onReady}
              onFatal={onFatal}
              onBaseReady={onBaseReady}
              onEquipReady={onEquipReady}
              onWarm={onWarm}
            />
          </div>
        ) : null}

        {/* above-clouds night flight backdrop — NASA public-domain photo, no sky/city 3D assets */}
        <div
          ref={skyRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[5] overflow-hidden will-change-transform"
          style={{ transformOrigin: '50% 42%' }}
        >
          <img
            src="/images/journey-night-sky.webp"
            alt=""
            width={2400}
            height={1350}
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>

        {/* pointer layer: drag to look around */}
        {mode === '3d' && ready ? (
          <div
            className="absolute inset-0 z-[8]"
            style={{ touchAction: 'pan-y' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-hidden
          />
        ) : null}

        {/* cinematic overlays */}
        <div
          ref={speedRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[9] opacity-0"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 50%, transparent 0deg 4.4deg, rgba(255,255,255,0.22) 4.5deg 4.7deg, transparent 4.8deg 9deg)',
            WebkitMaskImage: 'radial-gradient(circle at 50% 50%, transparent 0 30%, black 72%)',
            maskImage: 'radial-gradient(circle at 50% 50%, transparent 0 30%, black 72%)',
          }}
        />
        <div ref={flashRef} aria-hidden className="pointer-events-none absolute inset-0 z-[14] opacity-0" style={{ background: 'radial-gradient(ellipse at 50% 48%, #fff8ec 0%, #ffe9cf 42%, rgba(255,233,207,0.8) 100%)' }} />
        <div aria-hidden className="pointer-events-none absolute inset-0 z-[6]" style={{ background: 'radial-gradient(ellipse at 50% 45%, transparent 48%, rgba(0,0,0,0.55) 100%)' }} />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[7] h-[56%] bg-gradient-to-t from-ink via-ink/60 to-transparent sm:h-[46%]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[7] h-28 bg-gradient-to-b from-ink/80 to-transparent" />

        {/* top progress line with chapter ticks */}
        <div className="pointer-events-none absolute inset-x-0 top-[var(--header-h)] z-30 h-[4px] bg-white/[0.07] md:h-[3px]">
          <div ref={barRef} className="h-full origin-left bg-volt shadow-[0_0_14px_rgba(200,245,59,0.55)]" style={{ transform: 'scaleX(0)' }} />
          {JOURNEY.slice(1).map((c) => (
            <span key={c.id} aria-hidden className="absolute top-0 h-full w-[2px] -translate-x-1/2 bg-ink/80" style={{ left: `${c.from}%` }} />
          ))}
        </div>

        {/* top-right controls: compact touch dock (labels on phones, full labels on desktop) */}
        {ready || mode === 'pending' ? (
          <div className="absolute right-2.5 top-[calc(var(--header-h)+8px)] z-30 flex items-center gap-1.5 sm:right-3 md:right-6 md:top-[calc(var(--header-h)+14px)] md:gap-2">
            <button
              type="button"
              onClick={() => setNight((v) => !v)}
              className="glass inline-flex h-9 w-9 items-center justify-center rounded-full text-paper transition-colors hover:text-volt md:h-10 md:w-10"
              aria-pressed={night}
              aria-label={night ? 'Switch to standard evening lighting' : 'Switch to brighter evening lighting'}
              title={night ? 'Standard evening lighting' : 'Brighter evening lights'}
            >
              {night ? <Moon size={16} aria-hidden /> : <Sun size={16} aria-hidden />}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              className="glass inline-flex h-9 w-9 items-center justify-center rounded-full text-paper transition-colors hover:text-volt md:h-10 md:w-10"
              aria-pressed={sound}
              aria-label={sound ? 'Mute wind sound' : 'Play wind sound (off by default)'}
              title={sound ? 'Sound on' : 'Sound off'}
            >
              {sound ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
            </button>
            <button
              type="button"
              onClick={toggleExplore}
              disabled={!ready}
              className={clsx(
                'glass inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[0.7rem] font-bold uppercase tracking-wider transition-colors disabled:opacity-40 md:h-10 md:gap-2 md:px-3.5 md:text-xs',
                explore ? 'border-volt/50 bg-volt text-ink hover:text-ink' : 'text-paper hover:text-volt',
              )}
              aria-pressed={explore}
              aria-label={explore ? 'Exit explore mode' : 'Explore the floor'}
            >
              {explore ? <X size={14} aria-hidden /> : <Compass size={14} aria-hidden />}
              <span>{explore ? 'Exit' : 'Explore'}</span>
            </button>
            <a
              href="#explore"
              className="glass inline-flex h-9 items-center gap-1 rounded-full px-3 text-[0.7rem] font-bold uppercase tracking-wider text-paper transition-colors hover:text-volt md:h-10 md:gap-1.5 md:px-3.5 md:text-xs"
              aria-label="Skip the 3D journey and go to the main content"
            >
              <ChevronsRight size={14} aria-hidden /> <span>Skip</span>
            </a>
          </div>
        ) : null}

        {/* transient first-touch hint (phones/tablets) */}
        {ready && hint && !explore ? (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[calc(var(--header-h)+56px)] z-20 flex justify-center lg:hidden">
            <span className="glass animate-pulse-glow inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.66rem] font-bold uppercase tracking-[0.16em] text-paper/85">
              <Move size={13} className="text-volt" /> Drag to look around
            </span>
          </div>
        ) : null}

        {/* loading pill (canvas boot, then whichever scene group is still warming up, or the floor in explore mode) */}
        {mode === '3d' && (!ready || loadingNote) ? (
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15 bg-black/55 px-5 py-2.5 text-sm font-semibold text-paper backdrop-blur">
            <span className="inline-flex items-center gap-2">
              <Loader2 size={16} className="animate-spin text-volt" aria-hidden /> {!ready ? 'Opening the sky…' : loadingNote}
            </span>
          </div>
        ) : null}

        {/* chapter dots (desktop / large tablet) */}
        {ready ? (
          <nav aria-label="Story chapters" className="absolute right-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-center gap-1.5 lg:flex">
            {JOURNEY.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => jumpToChapter(i)}
                aria-label={`Chapter ${i + 1}: ${c.name}`}
                aria-current={i === chapterIdx ? 'step' : undefined}
                title={`${i + 1}. ${c.name}`}
                className="group flex h-5 w-5 items-center justify-center"
              >
                <span
                  className={clsx(
                    'block rounded-full transition-all duration-300',
                    i === chapterIdx ? 'h-2.5 w-2.5 bg-volt shadow-[0_0_12px_rgba(200,245,59,0.8)]' : 'h-1.5 w-1.5 bg-paper/35 group-hover:bg-paper',
                  )}
                />
              </button>
            ))}
          </nav>
        ) : null}

        {/* bottom content */}
        <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[calc(var(--action-bar-h)+16px)] md:px-8 lg:pb-10">
          <div className="mx-auto max-w-7xl">
            {explore && ready ? (
              <div className="pointer-events-auto max-w-3xl">
                <p className="kicker">Explore mode</p>
                <p className="mt-2 text-sm leading-relaxed text-paper/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
                  Pick a zone, then drag to look around the floor. No walking through walls.
                </p>
                <div className="scrollbar-none -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="group" aria-label="Choose a zone">
                  {ZONE_ORDER.map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => {
                        setZone(z);
                        setHotspot(null);
                        lookRef.current.x = 0;
                        lookRef.current.y = 0;
                      }}
                      className={clsx(
                        'min-h-[42px] shrink-0 rounded-full border px-4 py-2 text-sm font-bold transition-colors',
                        zone === z ? 'border-volt bg-volt text-ink' : 'border-white/25 bg-black/50 text-paper backdrop-blur hover:border-volt/60',
                      )}
                      aria-pressed={zone === z}
                    >
                      {EXPLORE_ZONES[z].label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div key={chapter.id} className="chapter-copy pointer-events-auto max-w-2xl">
                <p className="kicker flex items-center gap-2 text-[0.7rem] sm:text-[0.78rem]">
                  <span className="tabular-nums text-paper/75">
                    {chapterNum}
                    <span className="text-paper/45"> / {TOTAL}</span>
                  </span>
                  <span className="h-px w-5 bg-volt/60 sm:w-6" aria-hidden /> <span className="truncate">{chapter.name}</span>
                </p>
                {chapterIdx === 0 ? (
                  <h1 className={titleClass}>{heading}</h1>
                ) : (
                  <h2 className={titleClass}>{heading}</h2>
                )}
                <p className="mt-2 max-w-xl text-[0.95rem] leading-snug text-paper/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] sm:text-base sm:leading-relaxed">
                  {chapter.copy}
                </p>

                {activeHotspots ? (
                  <div className="mt-3">
                    <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
                      {activeHotspots.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => setHotspot(hotspot === h.id ? null : h.id)}
                          className={clsx(
                            'min-h-[38px] shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm',
                            hotspot === h.id
                              ? 'border-volt bg-volt text-ink'
                              : 'border-white/25 bg-black/45 text-paper backdrop-blur hover:border-volt/70',
                          )}
                          aria-expanded={hotspot === h.id}
                        >
                          {h.label}
                        </button>
                      ))}
                    </div>
                    {activeHotspotInfo ? (
                      <div className="card mt-2 max-w-md border-volt/30 bg-ink/90 p-3.5 backdrop-blur sm:p-4">
                        <p className="font-display text-base font-bold tracking-wide text-volt">{activeHotspotInfo.title}</p>
                        <p className="mt-1 text-[0.82rem] leading-relaxed text-paper/85 sm:text-sm">{activeHotspotInfo.text}</p>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-paper/65">Tap a hotspot to see what is in this zone.</p>
                    )}
                  </div>
                ) : null}

                {chapter.cta ? (
                  <Link href={chapter.cta.href} className="btn btn-volt mt-3.5 px-5 py-2.5 text-sm sm:mt-4">
                    {chapter.cta.label} <ArrowRight size={16} aria-hidden />
                  </Link>
                ) : null}

                {chapterIdx === 0 && ready ? (
                  <span
                    aria-hidden
                    className="mt-4 flex w-fit items-center gap-2 rounded-full border border-white/10 bg-black/35 px-3.5 py-1.5 text-[0.66rem] font-bold uppercase tracking-[0.18em] text-paper/85 backdrop-blur lg:hidden"
                  >
                    Swipe up to fly <ChevronDown size={14} className="animate-swipe-cue text-volt" />
                  </span>
                ) : null}
              </div>
            )}

            {chapterIdx === 0 && !explore && ready ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-6 hidden justify-center lg:flex" aria-hidden>
                <span className="inline-flex items-center gap-2 rounded-full bg-black/35 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-paper/80 backdrop-blur">
                  Scroll to dive <ChevronDown size={15} className="animate-swipe-cue text-volt" />
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {ready && !explore ? (
          <div className="pointer-events-none absolute bottom-6 right-16 z-20 hidden items-center gap-1.5 text-[0.68rem] font-semibold uppercase tracking-wider text-paper/55 lg:flex">
            <MapIcon size={13} aria-hidden /> Drag to look around
          </div>
        ) : null}
      </div>
    </section>
  );
}
