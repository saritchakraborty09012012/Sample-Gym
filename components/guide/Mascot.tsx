import type { GuideEmotion } from '@/lib/guide/types';

/**
 * T3 Guide mascot - original lightweight SVG character (no external assets).
 * Emotions: idle | wave | point | celebrate | thinking. Animation lives in app/guide.css.
 */
export default function Mascot({ emotion, busy = false }: { emotion: GuideEmotion; busy?: boolean }) {
  return (
    <svg
      className={`t3g-mascot t3g-emotion-${emotion}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      data-busy={busy ? 'true' : 'false'}
    >
      {/* antenna */}
      <line x1="32" y1="15" x2="32" y2="6" stroke="#c8f53b" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="32" cy="5" r="2.8" fill="#e2ff6b" />

      {/* soft body with top highlight */}
      <rect x="12" y="14" width="40" height="35" rx="15" fill="#c8f53b" stroke="#07080a" strokeWidth="1.8" />
      <rect x="17" y="17" width="24" height="7" rx="3.5" fill="#ffffff" opacity="0.24" />

      {/* visor */}
      <rect x="17.5" y="22" width="29" height="15" rx="7.5" fill="#0a0c0f" />

      {/* eyes */}
      <circle className="t3g-eye t3g-eye-left" cx="26" cy="29.5" r="3.1" fill="#c8f53b" />
      <circle className="t3g-eye t3g-eye-right" cx="38" cy="29.5" r="3.1" fill="#c8f53b" />

      {/* smile */}
      <path d="M27.5 42 Q32 46.5 36.5 42" stroke="#07080a" strokeWidth="2" fill="none" strokeLinecap="round" />

      {/* arms (translated to shoulders; CSS rotates around 0 0) */}
      <g transform="translate(13 34)">
        <g className="t3g-arm t3g-arm-left">
          <line x1="0" y1="0" x2="-8.5" y2="9.5" stroke="#c8f53b" strokeWidth="3" strokeLinecap="round" />
          <circle cx="-8.5" cy="9.5" r="2.6" fill="#f5f7f2" />
        </g>
      </g>
      <g transform="translate(51 34)">
        <g className="t3g-arm t3g-arm-right">
          <line x1="0" y1="0" x2="8.5" y2="9.5" stroke="#c8f53b" strokeWidth="3" strokeLinecap="round" />
          <circle cx="8.5" cy="9.5" r="2.6" fill="#f5f7f2" />
        </g>
      </g>

      {/* little boots */}
      <rect x="21" y="49" width="8" height="4" rx="2" fill="#07080a" stroke="#c8f53b" strokeWidth="1.2" />
      <rect x="35" y="49" width="8" height="4" rx="2" fill="#07080a" stroke="#c8f53b" strokeWidth="1.2" />

      {/* celebrate sparkles */}
      <path className="t3g-spark t3g-spark-1" d="M52 8 l1.5 3.2 3.2 1.5 -3.2 1.5 -1.5 3.2 -1.5 -3.2 -3.2 -1.5 3.2 -1.5z" fill="#e2ff6b" />
      <path className="t3g-spark t3g-spark-2" d="M9 12 l1.2 2.5 2.5 1.2 -2.5 1.2 -1.2 2.5 -1.2 -2.5 -2.5 -1.2 2.5 -1.2z" fill="#e2ff6b" />
      <path className="t3g-spark t3g-spark-3" d="M56 44 l1.1 2.3 2.3 1.1 -2.3 1.1 -1.1 2.3 -1.1 -2.3 -2.3 -1.1 2.3 -1.1z" fill="#e2ff6b" />

      {/* thinking dots */}
      <g className="t3g-think-dots" fill="#e2ff6b">
        <circle cx="45" cy="12" r="1.6" />
        <circle cx="50" cy="9" r="1.9" />
        <circle cx="55" cy="5.5" r="2.2" />
        <circle cx="59" cy="2" r="2.4" />
      </g>
    </svg>
  );
}
