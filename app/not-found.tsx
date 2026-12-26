import Link from 'next/link';
import { ArrowLeft, MapPin, Phone } from 'lucide-react';
import { SITE } from '@/lib/site';

export default function NotFound() {
  return (
    <div className="border-b border-line bg-ink pb-20 pt-[calc(var(--header-h)+3rem)] md:pb-28 md:pt-[calc(var(--header-h)+5rem)]">
      <div className="mx-auto max-w-3xl px-4 text-center md:px-6">
        <p className="font-display text-[7rem] font-black italic leading-none text-volt/20 sm:text-[10rem]">404</p>
        <h1 className="display-italic -mt-4 text-4xl text-paper sm:text-5xl">
          This page skipped <span className="text-volt">leg day.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted">
          The page you were looking for does not exist or has moved. Head back to the home page, or call the gym if you need
          help finding membership or timing details.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn btn-volt">
            <ArrowLeft size={16} aria-hidden /> Back to home
          </Link>
          <a href={SITE.phoneTel} className="btn btn-ghost">
            <Phone size={16} aria-hidden /> {SITE.phoneDisplay}
          </a>
          <Link href="/contact" className="btn btn-ghost">
            <MapPin size={16} aria-hidden /> Contact &amp; map
          </Link>
        </div>
      </div>
    </div>
  );
}
