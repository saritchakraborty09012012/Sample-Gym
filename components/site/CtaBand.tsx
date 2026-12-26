import Link from 'next/link';
import { ArrowRight, MessageCircle, Phone } from 'lucide-react';
import { SITE } from '@/lib/site';

export default function CtaBand({
  title = 'Your first session starts here.',
  copy = 'Call, WhatsApp or send an enquiry. The gym team will help you pick a plan and confirm timings and trial slots with you.',
}: {
  title?: string;
  copy?: string;
}) {
  return (
    <section className="relative overflow-hidden border-t border-line bg-ink-2 py-12 md:py-20">
      <div
        className="pointer-events-none absolute -left-24 top-1/2 h-[320px] w-[320px] -translate-y-1/2 rounded-full bg-volt/10 blur-[100px]"
        aria-hidden
      />
      <div className="relative mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 md:flex-row md:items-end md:justify-between md:gap-8 md:px-6">
        <div className="max-w-2xl">
          <p className="kicker">Club T3 GYM · Sector 4, Bokaro</p>
          <h2 className="display-italic mt-3 text-[2.2rem] leading-[0.94] text-paper sm:text-5xl sm:leading-[0.92] lg:text-6xl">{title}</h2>
          <p className="mt-3.5 text-[0.95rem] leading-relaxed text-muted sm:mt-4 sm:text-lg">{copy}</p>
        </div>
        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:gap-3">
          <Link href="/trial" className="btn btn-volt w-full sm:w-auto">
            Book a free trial <ArrowRight size={17} aria-hidden />
          </Link>
          <a href={SITE.phoneTel} className="btn btn-ghost w-full sm:w-auto">
            <Phone size={17} aria-hidden /> {SITE.phoneDisplay}
          </a>
          <a href={SITE.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost w-full sm:w-auto">
            <MessageCircle size={17} aria-hidden /> WhatsApp
          </a>
        </div>
      </div>
    </section>
  );
}
