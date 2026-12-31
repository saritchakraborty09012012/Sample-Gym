import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { ArrowRight, Camera } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import Reveal from '@/components/site/Reveal';
import CtaBand from '@/components/site/CtaBand';
import { getGallery } from '@/lib/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Gallery — 3D Reconstructions & Stills',
  description:
    'Look inside Club T3 GYM, Sector 4 Bokaro: in-house 3D reconstructions of the turf lane, studio, strength zone, cardio strip and Shree Mansion, plus reference stills.',
  alternates: { canonical: '/gallery' },
};

export default async function GalleryPage() {
  const items = await getGallery();

  return (
    <>
      <PageHero
        kicker="Gallery"
        title={
          <>
            A look <span className="text-volt">inside.</span>
          </>
        }
        copy="In-house 3D reconstructions and reference stills from the owner-supplied walkthrough. Renders are approximate illustrations of the real floor — not photographs."
      >
        <div className="flex flex-wrap gap-3">
          <Link href="/" className="btn btn-volt">
            Play the 3D journey <ArrowRight size={16} aria-hidden />
          </Link>
          <Link href="/trial" className="btn btn-ghost">
            Book a free trial
          </Link>
        </div>
      </PageHero>

      <section className="border-b border-line bg-ink py-10 md:py-20" data-guide-id="gallery-grid">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 md:gap-5">
            {items.map((g, i) => {
              const vertical = g.image_url.includes('reference-');
              const feature = i === 0;
              return (
                <Reveal
                  as="article"
                  key={`${g.image_url}-${g.sort_order}`}
                  delay={(i % 3) * 60}
                  className={clsx('card card-hover group overflow-hidden', feature && 'col-span-2 md:col-span-1')}
                >
                  <figure>
                    <div className="relative overflow-hidden bg-ink">
                      <img
                        src={g.image_url}
                        alt={g.alt_text}
                        width={vertical ? 1200 : 1600}
                        height={vertical ? 1500 : 1000}
                        loading={i < 3 ? 'eager' : 'lazy'}
                        decoding="async"
                        className={clsx(
                          'w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]',
                          vertical ? 'aspect-[4/5]' : feature ? 'aspect-[16/10] md:aspect-[4/3]' : 'aspect-[4/3]',
                        )}
                      />
                      <span className="absolute left-2 top-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-full border border-white/15 bg-black/65 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider text-paper backdrop-blur md:left-3 md:top-3 md:gap-1.5 md:px-2.5 md:py-1 md:text-[0.65rem]">
                        <Camera size={11} className="shrink-0 text-volt" aria-hidden /> <span className="truncate">{g.category}</span>
                      </span>
                    </div>
                    <figcaption className="p-3 md:p-5">
                      <h2 className="font-display text-[0.98rem] font-bold uppercase leading-tight tracking-wide text-paper md:text-xl">{g.title}</h2>
                      <p className="mt-1 line-clamp-2 text-[0.68rem] leading-snug text-muted md:mt-1.5 md:line-clamp-none md:text-xs md:leading-relaxed">
                        {g.credit}
                      </p>
                    </figcaption>
                  </figure>
                </Reveal>
              );
            })}
          </div>

          <Reveal className="card mt-6 border-volt/20 p-5 text-[0.82rem] leading-relaxed text-muted sm:text-sm md:mt-8 md:p-7">
            <p className="kicker">About these images</p>
            <p className="mt-2 max-w-3xl">
              The gym floor shown in the 3D renders is an in-house approximation built for this website from the owner-supplied
              walkthrough. Colours, spacing and equipment placement may differ from the real floor. Reference stills and the
              walkthrough were supplied by the gym and contain no people.
            </p>
          </Reveal>
        </div>
      </section>

      <CtaBand title="See it in 3D, then see it in person." />
    </>
  );
}
