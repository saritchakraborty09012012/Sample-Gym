import '../home.css';
import Journey from '@/components/journey/Journey';
import JsonLd from '@/components/site/JsonLd';
import AfterJourney from '@/components/home/AfterJourney';
import { getPrograms, getPublicPlans } from '@/lib/content';
import { getPaymentsMode } from '@/lib/payments';
import { FAQS, GYM_AMENITIES, SITE } from '@/lib/site';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [programs, plans] = await Promise.all([getPrograms(), getPublicPlans()]);
  const onlinePayments = getPaymentsMode() !== 'disabled';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ExerciseGym',
    '@id': `${SITE.url}/#gym`,
    name: 'Club T3 GYM — Sector 4 Branch',
    alternateName: 'Club T3 GYM',
    description:
      'Gym and fitness centre on the 2nd floor of Shree Mansion, City Centre, Sector 4, Bokaro Steel City — strength, cardio, functional training, studio and yoga enquiries.',
    url: SITE.url,
    telephone: SITE.phoneE164,
    image: [`${SITE.url}/images/og-cover.jpg`, `${SITE.url}/images/gallery/shree-mansion.webp`],
    address: {
      '@type': 'PostalAddress',
      streetAddress: '2nd Floor, Shree Mansion, Plot no. A/17, City Centre, Sector 4',
      addressLocality: 'Bokaro Steel City',
      addressRegion: 'Jharkhand',
      postalCode: '827004',
      addressCountry: 'IN',
    },
    geo: { '@type': 'GeoCoordinates', latitude: SITE.geo.lat, longitude: SITE.geo.lng },
    hasMap: SITE.mapsListing,
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '06:00',
        closes: '21:30',
      },
    ],
    sameAs: [SITE.instagram, SITE.mapsListing],
    amenityFeature: GYM_AMENITIES.map((name) => ({ '@type': 'LocationFeatureSpecification', name, value: true })),
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <JsonLd data={faqLd} />

      <Journey />

      <AfterJourney programs={programs} plans={plans} onlinePayments={onlinePayments} />
    </>
  );
}
