import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ExternalLink, Megaphone, Pin } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import CtaBand from '@/components/site/CtaBand';
import Reveal from '@/components/site/Reveal';
import { getPublicUpdates } from '@/lib/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Updates & Announcements',
  description: 'Latest news, schedule changes and announcements from Club T3 GYM, Sector 4 Branch, Bokaro Steel City.',
  alternates: { canonical: '/updates' },
};

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function UpdatesPage() {
  const updates = await getPublicUpdates();

  return (
    <>
      <PageHero
        kicker="Updates"
        title={
          <>
            Latest from <span className="text-volt">the gym.</span>
          </>
        }
        copy="Announcements, schedule notes and notices posted by the Club T3 GYM team. Check here before you visit."
      />

      <section className="border-b border-line bg-ink py-10 md:py-16" data-guide-id="updates-feed">
        <div className="mx-auto max-w-4xl px-4 md:px-6">
          {updates.length ? (
            <div className="grid gap-5">
              {updates.map((u, i) => {
                const ctaCls = 'btn btn-volt px-4 py-2 text-sm';
                return (
                  <Reveal as="article" key={u.id} delay={i * 50} className="card overflow-hidden">
                    {u.image_url ? <img src={u.image_url} alt="" loading={i === 0 ? 'eager' : 'lazy'} decoding="async" className="max-h-[360px] w-full object-cover" /> : null}
                    <div className="p-5 md:p-7">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        {u.pinned ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-volt/50 bg-volt/10 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-volt">
                            <Pin size={11} aria-hidden /> Pinned
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1.5">
                          <Megaphone size={13} className="text-volt" aria-hidden /> Announcement
                        </span>
                        {u.updated_at ? <span>· {fmtDate(u.updated_at)}</span> : null}
                      </div>
                      <h2 className="font-display mt-3 text-2xl font-bold uppercase leading-tight tracking-wide text-paper md:text-3xl">{u.title}</h2>
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-paper/85 md:text-base">{u.body}</p>
                      {u.link_url ? (
                        <div className="mt-5">
                          {u.link_url.startsWith('/') ? (
                            <Link href={u.link_url} className={ctaCls}>
                              {u.link_label || 'Learn more'} <ArrowRight size={15} aria-hidden />
                            </Link>
                          ) : (
                            <a href={u.link_url} target="_blank" rel="noopener noreferrer" className={ctaCls}>
                              {u.link_label || 'Learn more'} <ExternalLink size={14} aria-hidden />
                            </a>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </Reveal>
                );
              })}
            </div>
          ) : (
            <div className="card p-8 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-volt/40 bg-volt/10 text-volt">
                <Megaphone size={20} aria-hidden />
              </span>
              <h2 className="font-display mt-4 text-2xl font-bold uppercase tracking-wide text-paper">No announcements right now.</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
                New updates from the gym will appear here. For timings and membership details, message us or check the membership page.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Link href="/membership" className="btn btn-volt px-4 py-2 text-sm">
                  View membership <ArrowRight size={15} aria-hidden />
                </Link>
                <Link href="/contact" className="btn btn-ghost px-4 py-2 text-sm">
                  Contact the gym
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      <CtaBand />
    </>
  );
}
