import clsx from 'clsx';

export default function PageHero({
  kicker,
  title,
  copy,
  children,
  align = 'left',
}: {
  kicker: string;
  title: React.ReactNode;
  copy?: React.ReactNode;
  children?: React.ReactNode;
  align?: 'left' | 'center';
}) {
  return (
    <section className="relative overflow-hidden border-b border-line bg-ink pb-10 pt-[calc(var(--header-h)+2.25rem)] md:pb-20 md:pt-[calc(var(--header-h)+3.5rem)]">
      <div className="grid-noise absolute inset-0 opacity-60" aria-hidden />
      <div
        className="absolute -top-32 right-[-10%] h-[420px] w-[420px] rounded-full bg-volt/10 blur-[130px]"
        aria-hidden
      />
      <div
        className={clsx('relative mx-auto max-w-7xl px-4 md:px-6', align === 'center' && 'text-center')}
      >
        <p className="kicker">{kicker}</p>
        <h1 className="display-italic mt-3.5 max-w-4xl text-[2.65rem] leading-[0.9] text-paper sm:text-6xl sm:leading-[0.92] lg:text-7xl">{title}</h1>
        {copy ? (
          <p className={clsx('mt-4 max-w-2xl text-[0.98rem] leading-relaxed text-muted sm:mt-5 sm:text-lg', align === 'center' && 'mx-auto')}>
            {copy}
          </p>
        ) : null}
        {children ? <div className="mt-6 md:mt-7">{children}</div> : null}
      </div>
    </section>
  );
}
