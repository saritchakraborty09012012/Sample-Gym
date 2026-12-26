import postgres from 'postgres';
import { loadEnv } from './lib/env.mjs';

loadEnv();
const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const sql = postgres(url, { max: 1, prepare: false, ssl: 'require', connect_timeout: 20 });

const business = {
  name: 'Club T3 GYM',
  branch: 'Sector 4 Branch',
  fullName: 'Club T3 GYM | Sector 4 Branch',
  category: 'Gym & fitness centre',
  addressLine: '2nd Floor, Shree Mansion, Plot no. A/17',
  locality: 'City Center, Sector 4',
  city: 'Bokaro Steel City',
  state: 'Jharkhand',
  postalCode: '827004',
  landmark: 'Above Kisna Jewellers',
  plusCode: 'M49R+8W Bokaro Steel City, Jharkhand',
  phoneDisplay: '086034 26251',
  phoneE164: '+918603426251',
  phoneRaw: '918603426251',
  whatsappNote:
    'WhatsApp link opens a chat with the listed business phone. WhatsApp availability is not independently verified — call if there is no reply.',
  instagramUrl: 'https://www.instagram.com/clubt3gym.sec4/',
  instagramHandle: '@clubt3gym.sec4',
  mapsUrl:
    'https://www.google.com/maps/place/Club+T3+GYM+%7C+Sector+4+Branch/@23.6683294,86.1423326,17z/data=!4m6!3m5!1s0x39f42386fa0536b1:0x9b0dd332f5b6f3b1!8m2!3d23.6683294!4d86.1423326!16s%2Fg%2F11zzsnbpxm',
  coordinates: { lat: 23.6683294, lng: 86.1423326 },
  openingDate: '2026-10-27',
  verifiedOn: '2026-12-25',
  hours: {
    timezone: 'Asia/Kolkata',
    schedule: {
      mon: { open: '06:00', close: '21:30' },
      tue: { open: '06:00', close: '21:30' },
      wed: { open: '06:00', close: '21:30' },
      thu: { open: '06:00', close: '21:30' },
      fri: { open: '06:00', close: '21:30' },
      sat: { open: '06:00', close: '21:30' },
      sun: null
    },
    holidayNote: 'Hours may differ on public holidays. Please call the gym to confirm.',
    source: 'Google Maps business listing, retrieved 2026-12-25'
  }
};

const programmes = [
  {
    slug: 'strength-training', title: 'Strength Training', category: 'Strength', sort_order: 1, visibility: 'verified',
    summary: 'Free weights and strength equipment for structured, progressive training.',
    details: 'The Sector 4 gym lists strength training and shows strength equipment in its public walkthrough. Ask the gym about equipment induction and current floor guidance. No coaching package is assumed.'
  },
  {
    slug: 'cardio-workouts', title: 'Cardio Workouts', category: 'Cardio', sort_order: 2, visibility: 'verified',
    summary: 'Treadmills and spin bikes in a dedicated cardio strip.',
    details: 'The walkthrough shows treadmills and red spin bikes along the rubber-floor cardio zone. Ask the gym about machine availability during peak hours.'
  },
  {
    slug: 'functional-training', title: 'Functional Training', category: 'Functional', sort_order: 3, visibility: 'verified',
    summary: 'Turf lane, rower and open wood-floor space for functional sessions.',
    details: 'The Sector 4 branch includes a green turf lane, rowing machine and a wood-floor studio zone shown in its public walkthrough. Programme format and batch times are confirmed by the gym.'
  },
  {
    slug: 'personal-training', title: 'Personal Training', category: 'Coaching', sort_order: 4, visibility: 'enquiry_only',
    summary: 'Ask the gym about current personal-training options and coach availability.',
    details: 'Personal training is mentioned in the brief, but current packages, prices and trainer assignments are not yet verified. The website does not publish unconfirmed rates or trainer claims.'
  },
  {
    slug: 'yoga', title: 'Yoga', category: 'Mind & mobility', sort_order: 5, visibility: 'enquiry_only',
    summary: 'Ask the gym about current yoga sessions and schedule.',
    details: 'Yoga sessions were listed in the brief, but the schedule, instructor and pricing are not yet confirmed. Enquire directly with the gym for current details.'
  },
  {
    slug: 'hyrox-style', title: 'HYROX-style Training', category: 'Conditioning', sort_order: 6, visibility: 'hidden',
    summary: 'Seed item — unverified, hidden from public pages.',
    details: 'Recorded from the brief only. Not displayed publicly until the gym confirms availability and format.'
  },
  {
    slug: 'crossfit-style', title: 'CrossFit-style Training', category: 'Conditioning', sort_order: 7, visibility: 'hidden',
    summary: 'Seed item — unverified, hidden from public pages.',
    details: 'Recorded from the brief only. Not displayed publicly until the gym confirms availability and format.'
  },
  {
    slug: 'nutrition-guidance', title: 'Nutrition Guidance', category: 'Coaching', sort_order: 8, visibility: 'hidden',
    summary: 'Seed item — unverified, hidden from public pages.',
    details: 'Recorded from the brief only. Not displayed publicly until the gym confirms availability and practitioner qualifications.'
  }
];

const gallery = [
  { title: 'Turf lane & ceiling — 3D reconstruction', alt_text: 'In-house 3D reconstruction of the Club T3 GYM turf lane: green turf under white ceiling fans, blue LED coves and a black ceiling.', image_url: '/images/gallery/entry-axis.webp', category: '3D reconstruction', credit: 'In-house render (APPROXIMATE reconstruction)', sort_order: 1 },
  { title: 'Studio & chandelier — 3D reconstruction', alt_text: 'In-house 3D reconstruction of the wood-floor studio with the starburst LED chandelier, mirror wall and black ceiling fans.', image_url: '/images/gallery/studio-zone.webp', category: '3D reconstruction', credit: 'In-house render (APPROXIMATE reconstruction)', sort_order: 2 },
  { title: 'Spin bike — 3D reconstruction', alt_text: 'In-house 3D reconstruction of the red-and-black spin bike used on the cardio strip.', image_url: '/images/gallery/cardio-strip.webp', category: '3D reconstruction', credit: 'In-house render (APPROXIMATE reconstruction)', sort_order: 3 },
  { title: 'Shree Mansion — 3D reconstruction', alt_text: 'In-house 3D reconstruction of the Shree Mansion commercial façade with the Club T3 GYM second-floor frontage.', image_url: '/images/gallery/shree-mansion.webp', category: '3D reconstruction', credit: 'In-house render (APPROXIMATE reconstruction)', sort_order: 4 },
  { title: 'Entry reference still', alt_text: 'Reference still from the owner-supplied walkthrough video showing the turf lane and ceiling lighting at the gym entrance. No people visible.', image_url: '/images/gallery/reference-entry.webp', category: 'From supplied walkthrough', credit: 'Owner-supplied walkthrough still (no people visible)', sort_order: 5 },
  { title: 'Brand lockup', alt_text: 'Club T3 GYM logo lockup: italic white CLUB, volt-yellow T, white 3 and GYM on black.', image_url: '/images/gallery/brand-lockup.webp', category: 'Brand', credit: 'Club T3 GYM brand from supplied video, recreated for web', sort_order: 6 },
  { title: 'Strength zone — 3D reconstruction', alt_text: 'In-house 3D reconstruction of the squat rack and lifting platform in the wood-floor strength zone.', image_url: '/images/gallery/strength-zone.webp', category: '3D reconstruction', credit: 'In-house render (APPROXIMATE reconstruction)', sort_order: 7 }
];

try {
  await sql`insert into public.site_settings (key, value, is_public) values ('business', ${sql.json(business)}, true) on conflict (key) do nothing`;

  const journey = {
    chapters: [
      { id: 'sky', from: 0, to: 0.08, label: 'Night sky', copy: 'CLUB T3', note: 'Above the clouds at night. City lights below.' },
      { id: 'dive', from: 0.08, to: 0.18, label: 'Cloud dive', copy: 'Descend into Sector 4', note: 'Cloud descent toward the city lights.' },
      { id: 'city', from: 0.18, to: 0.32, label: 'Bokaro', copy: 'Sector 4, Bokaro', note: 'City Centre, Bokaro Steel City. Photo night-lights backdrop, no 3D city model.' },
      { id: 'building', from: 0.32, to: 0.44, label: 'Shree Mansion', copy: '2nd floor. Above Kisna Jewellers.', note: 'APPROXIMATE re-creation of the Shree Mansion frontage.' },
      { id: 'staircase', from: 0.44, to: 0.54, label: 'Staircase', copy: 'Your next level starts here.', note: 'Approximate stair route to the second floor.' },
      { id: 'entrance', from: 0.54, to: 0.60, label: 'Gym entrance', copy: 'Train. Transform. Thrive.', note: 'Glass doors open onto the Club T3 floor.' },
      { id: 'turf', from: 0.60, to: 0.70, label: 'Turf lane', copy: 'Functional training', note: 'Turf sprint lane under blue and warm LED chevrons.' },
      { id: 'strength', from: 0.70, to: 0.78, label: 'Strength', copy: 'Strength', note: 'Squat rig, plates, benches and selectorised stations.' },
      { id: 'cardio', from: 0.78, to: 0.84, label: 'Cardio', copy: 'Cardio', note: 'Treadmills, spin bikes and rower.' },
      { id: 'yoga', from: 0.84, to: 0.89, label: 'Yoga & coaching', copy: 'Yoga and personal coaching', note: 'Ask the gym for current sessions, coaching options and schedules.' },
      { id: 'membership', from: 0.89, to: 0.95, label: 'Membership', copy: 'Find your membership', note: 'Only verified plans can be purchased online.' },
      { id: 'join', from: 0.95, to: 1, label: 'Join', copy: 'Join Club T3', note: 'Call, WhatsApp, enquire or plan a visit.' }
    ]
  };
  await sql`insert into public.site_settings (key, value, is_public) values ('journey', ${sql.json(journey)}, true) on conflict (key) do nothing`;

  for (const p of programmes) {
    await sql`insert into public.programmes (slug, title, category, summary, details, visibility, active, sort_order)
      values (${p.slug}, ${p.title}, ${p.category}, ${p.summary}, ${p.details}, ${p.visibility}, true, ${p.sort_order})
      on conflict (slug) do nothing`;
  }

  for (const g of gallery) {
    await sql`insert into public.gallery_media (title, alt_text, image_url, category, credit, approved, sort_order)
      values (${g.title}, ${g.alt_text}, ${g.image_url}, ${g.category}, ${g.credit}, true, ${g.sort_order})
      on conflict do nothing`;
  }

  // Founding offer — REPORTED only, TERMS_PENDING, inactive. Never shown publicly until owner verifies.
  await sql`insert into public.membership_plans
    (slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, seats_total, seats_sold, auto_renew, active, terms_status, terms_notes, sort_order)
    values (
      'founding-19', '19 Founding Members Offer', 'Reported launch offer. Terms are pending owner confirmation and this plan cannot be purchased online.', 12, 12000, 0,
      ${sql.json(['Reported: one month of personal training included', 'Duration, validity, eligibility and renewal terms pending confirmation'])},
      true, null, 0, false, false, 'TERMS_PENDING',
      'REPORTED in third-party public posts (Dec 2026): ₹12,000 for 12 months including one month personal training (stated normal value ₹8,000). Not confirmed by the gym. Do not publish, advertise or accept payment until the owner confirms exact terms.', 1
    ) on conflict (slug) do nothing`;

  await sql`insert into public.offers (slug, title, description, price_inr, duration_months, inclusions, terms_notes, active, terms_status)
    values (
      'founding-19', '19 Founding Members Offer', 'Reported launch offer with unconfirmed terms. Hidden from public pages until verified.', 12000, 12,
      ${sql.json(['Reported: one month of personal training included'])},
      'TERMS_PENDING — third-party report only; no seat countdown, validity or payment enabled.', false, 'TERMS_PENDING'
    ) on conflict (slug) do nothing`;

  const counts = await sql`select
    (select count(*) from public.site_settings) as settings,
    (select count(*) from public.programmes) as programmes,
    (select count(*) from public.membership_plans) as plans,
    (select count(*) from public.offers) as offers,
    (select count(*) from public.gallery_media) as gallery`;
  console.log('Seed complete:', counts[0]);
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
