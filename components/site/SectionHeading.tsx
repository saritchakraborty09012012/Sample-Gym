import clsx from 'clsx';

export default function SectionHeading({
  kicker,
  title,
  copy,
  align = 'left',
  className,
}: {
  kicker: string;
  title: React.ReactNode;
  copy?: React.ReactNode;
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div className={clsx('max-w-3xl', align === 'center' && 'mx-auto text-center', className)}>
      <p className="kicker">{kicker}</p>
      <h2 className="display-italic mt-3 text-[2.2rem] leading-[0.94] text-paper sm:text-5xl sm:leading-[0.92] lg:text-6xl">{title}</h2>
      {copy ? <p className="mt-3.5 text-[0.95rem] leading-relaxed text-muted sm:mt-4 sm:text-lg">{copy}</p> : null}
    </div>
  );
}
