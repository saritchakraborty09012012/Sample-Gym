/**
 * Single source of truth for verified business facts and site content.
 * Every value here is either sourced in FACTS.md or explicitly hidden/enquiry-only.
 * Exception: the three launch plans in lib/plans.ts are owner-approved display
 * placeholders (D-034) until final prices and inclusions are confirmed.
 */

import { SITE_URL } from '@/lib/site-url';

export const SITE = {
  name: 'Club T3 GYM',
  branch: 'Sector 4 Branch',
  legalName: 'Club T3 GYM | Sector 4 Branch',
  tagline: 'Train. Transform. Thrive.',
  description:
    'Club T3 GYM, Sector 4 Branch — a 2nd-floor strength, cardio, functional and yoga gym at Shree Mansion, City Centre, Sector 4, Bokaro Steel City (above Kisna Jewellers).',
  url: SITE_URL,
  phoneDisplay: '086034 26251',
  phoneE164: '+918603426251',
  phoneTel: 'tel:+918603426251',
  whatsappUrl:
    'https://wa.me/918603426251?text=' +
    encodeURIComponent('Hi Club T3 GYM (Sector 4, Bokaro), I would like to know more about membership.'),
  instagram: 'https://www.instagram.com/clubt3gym.sec4/',
  instagramHandle: '@clubt3gym.sec4',
  addressLine1: '2nd Floor, Shree Mansion, Plot no. A/17',
  addressLine2: 'City Centre, Sector 4, Bokaro Steel City',
  addressRegion: 'Jharkhand 827004, India',
  addressShort: 'Shree Mansion, City Centre, Sector 4, Bokaro Steel City',
  landmark: 'Above Kisna Jewellers',
  plusCode: 'M49R+8W Bokaro Steel City, Jharkhand',
  geo: { lat: 23.6683294, lng: 86.1423326 },
  opened: '27 October 2026',
  category: 'Gym · Unisex',
  mapsDirections:
    'https://www.google.com/maps/dir/?api=1&destination=23.6683294,86.1423326&destination_place_id=',
  mapsListing:
    'https://www.google.com/maps/search/?api=1&query=Club+T3+GYM+Sector+4+Branch+Shree+Mansion+Bokaro',
  // Hours only from verified listing. 0 = Sunday, 1 = Monday ... 6 = Saturday.
  hours: {
    0: null,
    1: { open: '06:00', close: '21:30' },
    2: { open: '06:00', close: '21:30' },
    3: { open: '06:00', close: '21:30' },
    4: { open: '06:00', close: '21:30' },
    5: { open: '06:00', close: '21:30' },
    6: { open: '06:00', close: '21:30' },
  } as Record<number, { open: string; close: string } | null>,
  hoursDisplay: 'Mon–Sat: 6:00 AM – 9:30 PM · Sunday: Closed',
  timezone: 'Asia/Kolkata',
} as const;

export const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/programs', label: 'Programs' },
  { href: '/membership', label: 'Membership' },
  { href: '/gallery', label: 'Gallery' },
  { href: '/trial', label: 'Free Trial' },
  { href: '/contact', label: 'Contact' },
] as const;

export const FOOTER_LINKS = [
  { href: '/programs', label: 'Programs' },
  { href: '/membership', label: 'Membership' },
  { href: '/trainers', label: 'Trainers' },
  { href: '/gallery', label: 'Gallery' },
  { href: '/contact', label: 'Contact & Map' },
  { href: '/trial', label: 'Free Trial' },
  { href: '/join', label: 'Membership Enquiry' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Use' },
] as const;

export type Program = {
  slug: string;
  title: string;
  category: string;
  summary: string;
  details: string;
  visibility: 'verified' | 'enquiry_only' | 'hidden';
  sort_order: number;
};

export const PROGRAM_FALLBACK: Program[] = [
  {
    slug: 'strength-training',
    title: 'Strength Training',
    category: 'Strength',
    summary: 'Free weights and strength equipment for structured, progressive training.',
    details:
      'A dedicated strength zone with dumbbells, benches, a squat rack and selectorised machines. Ask the front desk about a beginner induction.',
    visibility: 'verified',
    sort_order: 1,
  },
  {
    slug: 'cardio-workouts',
    title: 'Cardio Workouts',
    category: 'Cardio',
    summary: 'Treadmills and spin bikes in a dedicated cardio strip.',
    details:
      'Treadmills, spin bikes and a rower on dark rubber flooring beside the turf lane. Suitable for warm-ups, conditioning and steady-state sessions.',
    visibility: 'verified',
    sort_order: 2,
  },
  {
    slug: 'functional-training',
    title: 'Functional Training',
    category: 'Functional',
    summary: 'Turf lane, rower and open wood-floor space for functional sessions.',
    details:
      'A green sprint turf lane runs through the gym with a wood-floor studio space for mobility and functional work.',
    visibility: 'verified',
    sort_order: 3,
  },
  {
    slug: 'personal-training',
    title: 'Personal Training',
    category: 'Coaching',
    summary: 'Ask the gym about current personal-training options and coach availability.',
    details:
      'Personal training is offered as an enquiry-only service. Current packages, prices and coach assignments are confirmed by the gym directly.',
    visibility: 'enquiry_only',
    sort_order: 4,
  },
  {
    slug: 'yoga',
    title: 'Yoga',
    category: 'Mind & mobility',
    summary: 'Ask the gym about current yoga sessions and schedule.',
    details:
      'Yoga sessions are enquiry-only on this website until the class schedule is confirmed by the gym.',
    visibility: 'enquiry_only',
    sort_order: 5,
  },
];

export type GalleryItem = {
  title: string;
  alt_text: string;
  image_url: string;
  category: string;
  credit: string;
  sort_order: number;
};

export const GALLERY_FALLBACK: GalleryItem[] = [
  {
    title: 'Turf lane & ceiling — 3D reconstruction',
    alt_text:
      'In-house 3D reconstruction of the Club T3 GYM turf lane: green turf under white ceiling fans, blue LED coves and a black ceiling.',
    image_url: '/images/gallery/entry-axis.webp',
    category: '3D reconstruction',
    credit: 'In-house render (APPROXIMATE reconstruction)',
    sort_order: 1,
  },
  {
    title: 'Studio & chandelier — 3D reconstruction',
    alt_text:
      'In-house 3D reconstruction of the wood-floor studio with the starburst LED chandelier, mirror wall and black ceiling fans.',
    image_url: '/images/gallery/studio-zone.webp',
    category: '3D reconstruction',
    credit: 'In-house render (APPROXIMATE reconstruction)',
    sort_order: 2,
  },
  {
    title: 'Spin bike — 3D reconstruction',
    alt_text: 'In-house 3D reconstruction of the red-and-black spin bike used on the cardio strip.',
    image_url: '/images/gallery/cardio-strip.webp',
    category: '3D reconstruction',
    credit: 'In-house render (APPROXIMATE reconstruction)',
    sort_order: 3,
  },
  {
    title: 'Shree Mansion — 3D reconstruction',
    alt_text:
      'In-house 3D reconstruction of the Shree Mansion commercial façade with the Club T3 GYM second-floor frontage.',
    image_url: '/images/gallery/shree-mansion.webp',
    category: '3D reconstruction',
    credit: 'In-house render (APPROXIMATE reconstruction)',
    sort_order: 4,
  },
  {
    title: 'Entry reference still',
    alt_text:
      'Reference still from the owner-supplied walkthrough video showing the turf lane and ceiling lighting at the gym entrance. No people visible.',
    image_url: '/images/gallery/reference-entry.webp',
    category: 'From supplied walkthrough',
    credit: 'Owner-supplied walkthrough still (no people visible)',
    sort_order: 5,
  },
  {
    title: 'Brand lockup',
    alt_text: 'Club T3 GYM logo lockup: italic white CLUB, volt-yellow T, white 3 and GYM on black.',
    image_url: '/images/gallery/brand-lockup.webp',
    category: 'Brand',
    credit: 'Club T3 GYM brand from supplied video, recreated for web',
    sort_order: 6,
  },
  {
    title: 'Strength zone — 3D reconstruction',
    alt_text: 'In-house 3D reconstruction of the squat rack and lifting platform in the wood-floor strength zone.',
    image_url: '/images/gallery/strength-zone.webp',
    category: '3D reconstruction',
    credit: 'In-house render (APPROXIMATE reconstruction)',
    sort_order: 7,
  },
];

export const FAQS = [
  {
    q: 'Where is Club T3 GYM, Sector 4 Branch located?',
    a: 'It is on the 2nd floor of Shree Mansion, Plot no. A/17, City Centre, Sector 4, Bokaro Steel City, Jharkhand 827004 — above Kisna Jewellers. Plus code: M49R+8W.',
  },
  {
    q: 'What are the gym timings?',
    a: 'Monday to Saturday, 6:00 AM to 9:30 PM. The gym is closed on Sundays.',
  },
  {
    q: 'Is there a free trial?',
    a: 'You can send a trial enquiry through this website or call the gym. Free-trial availability and slots are confirmed by the gym directly.',
  },
  {
    q: 'What are the membership prices?',
    a: 'Club T3 GYM has three plans: Ignite at ₹1,499 for 1 month, Momentum at ₹3,999 for 3 months and Elite at ₹11,999 for 12 months. Every plan includes full access to the strength, cardio, turf and studio floor. See the Membership page for details.',
  },
  {
    q: 'Do you offer personal training and yoga?',
    a: 'Yes - personal training and yoga are offered as enquiry-only services. Ask the gym for current packages, coach availability and class timings.',
  },
  {
    q: 'Can I pay membership fees online?',
    a: 'Online checkout on this website opens once the payment gateway is live. Until then, join at the gym desk or on WhatsApp and the team will confirm your slot and payment option.',
  },
] as const;

export const GYM_AMENITIES = [
  'Strength & free-weight zone',
  'Cardio strip — treadmills, spin bikes, rower',
  'Functional sprint turf lane',
  'Wood-floor studio for mobility & yoga',
  'Unisex gym',
  'Air-conditioned interiors',
] as const;

/**
 * Internal model catalogue (16 Blender assets live under /public/models; the night sky flight is a NASA public-domain photo).
 * The journey loads the `.draco.glb` copies (D-039: same geometry, vertices/triangles compressed with KHR_draco_mesh_compression,
 * embedded textures untouched) so the 16 assets transfer ~2.8x smaller. The original `_v01.glb` files stay for QA/lineage.
 * Bump the filename whenever a model changes: `/models/*` is served immutable.
 */
export const MODELS = {
  mansion: '/models/T3_CITY_ShreeMansion_v01.draco.glb',
  stair: '/models/T3_ENTRY_StairDoors_v01.draco.glb',
  shell: '/models/T3_GYM_Shell_v01.draco.glb',
  floor: '/models/T3_GYM_FloorSet_v01.draco.glb',
  lights: '/models/T3_GYM_CeilingLights_v01.draco.glb',
  fans: '/models/T3_GYM_FansChandelier_v01.draco.glb',
  turf: '/models/T3_GYM_TurfLane_v01.draco.glb',
  signage: '/models/T3_GYM_WallSignage_v01.draco.glb',
  artwork: '/models/T3_GYM_ArtworkPanel_v01.draco.glb',
  treadmill: '/models/T3_GYM_Treadmill_v01.draco.glb',
  spinbike: '/models/T3_GYM_SpinBike_v01.draco.glb',
  rower: '/models/T3_GYM_Rower_v01.draco.glb',
  bench: '/models/T3_GYM_BenchDumbbell_v01.draco.glb',
  squatrack: '/models/T3_GYM_SquatRack_v01.draco.glb',
  cable: '/models/T3_GYM_CableMachine_v01.draco.glb',
  yoga: '/models/T3_GYM_YogaProps_v01.draco.glb',
} as const;

/** Journey chapters — mirrors site_settings.journey (scroll range 0..100). */
export const JOURNEY = [
  { id: 'sky', name: 'Night sky', from: 0, to: 8, title: 'Club T3 GYM', copy: 'Sector 4, Bokaro. Night flight above the clouds.', cta: null },
  { id: 'dive', name: 'Cloud dive', from: 8, to: 18, title: '', copy: 'Down through the clouds toward the lights of Bokaro Steel City.', cta: null },
  { id: 'city', name: 'Bokaro', from: 18, to: 32, title: 'Sector 4, Bokaro', copy: 'City lights from above. City Centre — the commercial heart of Sector 4.', cta: null },
  { id: 'building', name: 'Shree Mansion', from: 32, to: 44, title: '2nd floor. Above Kisna Jewellers.', copy: 'Shree Mansion, Plot A/17, City Centre, Sector 4.', cta: null },
  { id: 'stairs', name: 'Stairs', from: 44, to: 54, title: 'Two floors up', copy: 'A clean climb, one light line leading the way.', cta: null },
  { id: 'doors', name: 'Doors', from: 54, to: 60, title: 'Train. Transform. Thrive.', copy: 'Glass doors open into the training floor.', cta: null },
  { id: 'turf', name: 'Turf lane', from: 60, to: 70, title: 'Functional training', copy: 'Sprint lane, rower and open turf for functional sessions.', cta: { href: '/programs', label: 'Explore programs' } },
  { id: 'strength', name: 'Strength', from: 70, to: 78, title: 'Strength', copy: 'Free weights, racks and machines for structured progression.', cta: { href: '/programs', label: 'Strength training' } },
  { id: 'cardio', name: 'Cardio', from: 78, to: 84, title: 'Cardio', copy: 'Treadmills, spin bikes and a rower in one dedicated strip.', cta: { href: '/programs', label: 'Cardio workouts' } },
  { id: 'yoga', name: 'Studio & yoga', from: 84, to: 89, title: 'Studio, yoga & coaching', copy: 'Warm wood floor, mirror wall and space to reset.', cta: { href: '/trial', label: 'Book a trial' } },
  { id: 'membership', name: 'Membership', from: 89, to: 95, title: 'Membership', copy: 'Three simple plans from ₹1,499 — full access to strength, cardio, turf and studio.', cta: { href: '/membership', label: 'View plans' } },
  { id: 'join', name: 'Join', from: 95, to: 100, title: 'Your first session starts here.', copy: 'Call, WhatsApp or send an enquiry — the gym will confirm plans and slots.', cta: { href: '/trial', label: 'Book a free trial' } },
] as const;

export function waLink(message: string) {
  return `https://wa.me/918603426251?text=${encodeURIComponent(message)}`;
}

export function formatINR(value: number) {
  return `₹${new Intl.NumberFormat('en-IN').format(value)}`;
}
