import type { Metadata } from 'next';
import SignupFlow from '@/components/account/SignupFlow';

export const metadata: Metadata = {
  title: 'Member Sign Up',
  description: 'Create your Club T3 GYM member account: verify your registered email, then set your date of birth and password.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/account/signup' },
};

type SignupPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function MemberSignupPage({ searchParams }: SignupPageProps) {
  // D-064: the checkout hand-off links here with the buyer's email, name and phone pre-filled.
  const sp = await searchParams;
  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-4xl px-4 md:px-6">
        <p className="kicker">Member account</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Create your <span className="text-volt">account.</span>
        </h1>
        <div className="mt-8" data-guide-id="account-signup-form">
          <SignupFlow
            kind="member"
            prefill={{
              email: get('email') || undefined,
              name: get('name') || undefined,
              phone: get('phone') || undefined,
            }}
          />
        </div>
      </div>
    </div>
  );
}
