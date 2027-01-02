import type { Metadata } from 'next';
import SignupFlow from '@/components/account/SignupFlow';

export const metadata: Metadata = {
  title: 'Trainer Sign Up',
  description: 'Create the password for the trainer login email added by a Club T3 GYM admin.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/trainer/signup' },
};

export default function TrainerSignupPage() {
  return (
    <div className="border-b border-line bg-ink pb-16 pt-[calc(var(--header-h)+2.5rem)] md:pb-24 md:pt-[calc(var(--header-h)+4rem)]">
      <div className="mx-auto max-w-4xl px-4 md:px-6">
        <p className="kicker">Trainer account</p>
        <h1 className="display-italic mt-3 text-4xl text-paper sm:text-5xl">
          Trainer <span className="text-volt">sign up.</span>
        </h1>
        <div className="mt-8">
          <SignupFlow kind="trainer" />
        </div>
      </div>
    </div>
  );
}
