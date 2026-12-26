import Link from 'next/link';
import clsx from 'clsx';

export default function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" aria-label="Club T3 GYM — home" className={clsx('group inline-flex shrink-0 items-baseline gap-1.5 leading-none', className)}>
      <span
        className={clsx(
          'display-italic whitespace-nowrap tracking-tight text-paper transition-colors',
          compact ? 'text-2xl' : 'text-[1.6rem] sm:text-[1.7rem] md:text-[1.9rem]',
        )}
      >
        <span>CLUB</span>{' '}
        <span className="text-volt drop-shadow-[0_0_14px_rgba(200,245,59,0.35)]">T</span>
        <span>3</span> <span>GYM</span>
      </span>
    </Link>
  );
}
