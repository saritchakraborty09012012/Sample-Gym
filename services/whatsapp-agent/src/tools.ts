import type { Tool, ToolResult } from '@wappy_ai/core';
import {
  findFaq,
  findFeature,
  formatRs,
  planDuration,
  siteUrlFor,
  type KnowledgePage,
  type KnowledgePolicy,
  type PublicSiteKnowledge,
} from './knowledge-data.ts';

/**
 * Read-only customer-support tools for the WhatsApp agent.
 *
 * Every tool answers ONLY from the public website knowledge (plans, timings, location, trial,
 * contact, programs, trainers, public pages, policies). There is no payment, member, admin or
 * database access here at all: payment/account-status answers are deterministic guards that send
 * the customer to the website to log in. All tools are `readOnly: true`, `confirmBefore: false`.
 */

const NO_ARGS = { type: 'object', properties: {}, additionalProperties: false } as const;

function ok(toolName: string, data: unknown): ToolResult {
  return { toolName, ok: true, data };
}

function clip(text: string | undefined, max = 260): string {
  const s = (text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function pageUrl(siteUrl: string, routePath: string): string {
  return siteUrlFor(siteUrl, routePath);
}

function matchPolicy(data: PublicSiteKnowledge, topic: string): KnowledgePolicy | null {
  const q = topic.toLowerCase().trim();
  if (!q) return null;
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !['the', 'and', 'for', 'policy', 'rules', 'about', 'what', 'kya', 'hai', 'ke', 'ki', 'ka'].includes(t));
  let best: KnowledgePolicy | null = null;
  let bestScore = 0;
  for (const p of data.policies) {
    const hay = `${p.id} ${p.title} ${p.summary} ${p.details || ''} ${(p.keywords || []).join(' ')}`.toLowerCase();
    let score = 0;
    if (hay.includes(q)) score += 3;
    for (const t of tokens) if (hay.includes(t)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore > 0 ? best : null;
}

const PAGE_STOP_WORDS = new Set(['the', 'page', 'link', 'open', 'please', 'website', 'site', 'par', 'ke', 'ki', 'ka', 'kya', 'hai', 'for', 'and', 'url', 'kaha', 'kahan', 'send', 'share', 'dikhao', 'batao']);

function matchPage(data: PublicSiteKnowledge, query: string): KnowledgePage | null {
  const q = query.toLowerCase().trim().replace(/^https?:\/\/[^/]+/, '').replace(/^\/+|\/+$/g, '');
  if (!q) return null;
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !PAGE_STOP_WORDS.has(t));
  if (tokens.length === 0) return null;
  let best: KnowledgePage | null = null;
  let bestScore = 0;
  for (const p of data.pages) {
    const idShort = p.id.replace(/^page-/, '');
    const pathNorm = p.path.replace(/^\/+|\/+$/g, '');
    // Exact id / path match always wins (e.g. "trial", "membership", "/account/login").
    if (q === p.id || q === p.path || q === idShort || q === pathNorm) return p;
    const pathTokens = pathNorm.split(/[^a-z0-9]+/).filter(Boolean);
    const title = p.title.toLowerCase();
    const keywords = (p.keywords || []).join(' ').toLowerCase();
    const summary = `${p.summary} ${p.details || ''}`.toLowerCase();
    let score = 0;
    for (const t of tokens) {
      // Path/title matches matter far more than a passing mention in a summary.
      if (pathTokens.includes(t) || (t.length >= 4 && pathTokens.some((pt) => pt.includes(t)))) score += 3;
      if (title.includes(t)) score += 2;
      if (keywords.includes(t)) score += 1.5;
      if (summary.includes(t)) score += 0.5;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore > 0 ? best : null;
}

function pagePayload(p: KnowledgePage, siteUrl: string) {
  return {
    title: p.title,
    path: p.path,
    url: pageUrl(siteUrl, p.path),
    summary: clip(p.summary, 220),
  };
}

export function createSupportTools(data: PublicSiteKnowledge, siteUrl: string): Tool[] {
  const site = data.site;
  const accountUrl = pageUrl(siteUrl, '/account');
  const loginUrl = pageUrl(siteUrl, '/account/login');
  const checkoutUrl = pageUrl(siteUrl, '/checkout');
  const membershipUrl = pageUrl(siteUrl, '/membership');
  const trialUrl = pageUrl(siteUrl, '/trial');
  const contactUrl = pageUrl(siteUrl, '/contact');
  const joinUrl = pageUrl(siteUrl, '/join');
  const programsUrl = pageUrl(siteUrl, '/programs');
  const trainersUrl = pageUrl(siteUrl, '/trainers');
  const updatesUrl = pageUrl(siteUrl, '/updates');
  const refundsUrl = pageUrl(siteUrl, '/refunds');

  const tools: Tool[] = [];

  tools.push({
    name: 'get_membership_plans',
    description:
      'Get Club T3 GYM membership plans and prices (Ignite, Momentum, Elite): cost, duration, what is included, and the Membership page link. Keywords: membership plan plans price prices cost fees fee charges charge rate kitne ka kitne ki kitna paisa paise daam kimat package packages monthly quarterly yearly annual ignite momentum elite joining fee offer discount.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      return ok('get_membership_plans', {
        gym: `${site.name}, ${site.branch}`,
        plans: data.plans.map((p) => ({
          name: p.name,
          price_inr: p.price_inr,
          price_text: `${formatRs(p.price_inr)} for ${planDuration(p.duration_months)}`,
          duration_months: p.duration_months,
          summary: clip(p.summary, 230),
        })),
        includes: 'Every plan includes full access to the strength, cardio, turf and studio floor. Unisex, air-conditioned gym.',
        membership_page: membershipUrl,
        note: 'Prices are those shown on the Membership page. Online payment availability depends on the payment gateway being enabled; the membership activates only after payment is verified on the server.',
      });
    },
  });

  tools.push({
    name: 'get_gym_timings',
    description:
      'Get Club T3 GYM opening hours, closing time, Sunday closure and holiday note. Keywords: timings timing time times hours open opens opening close closes closed closing sunday monday saturday holiday holidays kab kitne baje khulta khula khuli band chalu raviwar itwar subah shaam gym kab tak khula rehta hai.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const timingsFaq = findFaq(data, 'timings');
      return ok('get_gym_timings', {
        timings: site.hours,
        answer: clip(timingsFaq?.a || site.hours, 260),
        holiday_note: 'Hours may differ on public holidays, so call the gym if unsure.',
        phone: site.phone,
        contact_page: contactUrl,
        updates_page: updatesUrl,
      });
    },
  });

  tools.push({
    name: 'get_location',
    description:
      'Get Club T3 GYM address, floor, landmark, plus code, directions and contact page link. Keywords: location address where located kaha kahan kidhar pata reach directions map landmark plus code Shree Mansion Kisna Jewellers City Centre Sector 4 Bokaro Steel City 827004 floor building how to reach.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      return ok('get_location', {
        address: site.address,
        landmark: site.landmark,
        plus_code: site.plusCode,
        hours: site.hours,
        phone: site.phone,
        contact_page: contactUrl,
      });
    },
  });

  tools.push({
    name: 'get_free_trial_info',
    description:
      'Get how the Club T3 GYM free trial works, how to request or book a trial slot, and the Free Trial page link. Keywords: free trial demo try visit book slot trial kaise book kare muft first session trial chahiye trial form.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const faq = findFaq(data, 'trial');
      return ok('get_free_trial_info', {
        free_trial: clip(faq?.a || 'Yes - you can request a free trial through the Free Trial page, call 086034 26251 or message the gym on WhatsApp.', 300),
        how_to_request: `Request online at ${trialUrl}, call ${site.phone} or message the gym on WhatsApp.`,
        trial_page: trialUrl,
        note: 'Trial availability and the exact slot are confirmed by the gym directly. Trial requests are not confirmed bookings until the gym responds.',
      });
    },
  });

  tools.push({
    name: 'get_contact_info',
    description:
      'Get Club T3 GYM contact details: phone number, WhatsApp number, Instagram handle, contact page and membership enquiry form link. Keywords: contact phone number mobile call whatsapp instagram insta email enquiry inquiry callback call back join membership enquiry sampark baat karna.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const faq = findFaq(data, 'contact');
      return ok('get_contact_info', {
        phone: site.phone,
        phone_international: site.phoneInternational,
        whatsapp: site.whatsapp,
        instagram: site.instagram,
        hours: site.hours,
        answer: clip(faq?.a || '', 240),
        contact_page: contactUrl,
        enquiry_form: joinUrl,
      });
    },
  });

  tools.push({
    name: 'get_payment_help',
    description:
      'Get public help on how online membership payment works: checkout steps, accepted methods (card, UPI, net banking), secure hosted payment window, card-details safety, auto-pay explanation, receipts and payment safety. Keywords: payment pay online upi card net banking checkout autopay auto-pay recurring mandate subscription receipt payment methods payment kaise kare kaise pay kare fees kaise bhare card details kaha enter kare secure payment.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const payFaq = findFaq(data, 'pay my membership online');
      const methodFaq = findFaq(data, 'payment methods');
      const cardFaq = findFaq(data, 'card details');
      const autoFaq = findFaq(data, 'auto-pay');
      return ok('get_payment_help', {
        online_payment: clip(payFaq?.a || '', 240),
        methods: clip(methodFaq?.a || '', 220),
        card_details: clip(cardFaq?.a || '', 220),
        auto_pay: clip(autoFaq?.a || '', 280),
        receipt: 'Keep the payment success page open for a little while - it checks the payment status automatically and shows a receipt for a verified captured UPI payment.',
        important: `For your own payment status, plan, bills or payment history, log in to see them at ${accountUrl}. WhatsApp support cannot look up payment or account records. If money was deducted and it is not showing after login, call ${site.phone} with your order reference.`,
        safety: 'The gym never asks for OTP, PIN, CVV or passwords over chat or phone. Only pay through the gym website checkout or at the gym desk.',
        checkout_page: checkoutUrl,
        account_page: accountUrl,
        login_page: loginUrl,
      });
    },
  });

  tools.push({
    name: 'get_member_account_help',
    description:
      'Get help creating a member account, logging in, resetting a forgotten password, and finding the member account page. Keywords: member account login log in sign in signup sign up register forgot password reset password account kaise banaye login kaise kare password bhool gaya member account.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const loginFaq = findFaq(data, 'log in to my member account');
      return ok('get_member_account_help', {
        how_to_login: clip(loginFaq?.a || '', 300),
        signup: 'Create a password on the Member Sign-up page using the email the gym already added to its registry. If your email is not recognised, ask the gym desk to add it.',
        forgot_password: 'Use the Forgot password link on the Member Login page with the email the gym added for you.',
        login_page: loginUrl,
        signup_page: pageUrl(siteUrl, '/account/signup'),
        account_page: accountUrl,
        important: `For your own plan, bills and payment status, log in to see them at ${accountUrl}. WhatsApp support cannot view or change account records.`,
      });
    },
  });

  tools.push({
    name: 'get_facilities_and_programs',
    description:
      'Get Club T3 GYM training floor facilities and programs: strength zone, cardio, functional training, turf lane, studio, equipment, air-conditioned unisex gym, yoga, personal training, parking/locker/shower notes and the Programs page link. Keywords: programs programme programs strength cardio functional turf studio zone zones equipment machines weights dumbbells treadmill facilities amenities ac air conditioned unisex ladies women girls yoga zumba parking locker shower changing room workout floor beginner.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const floor = findFeature(data, 'feature-floor');
      const journey = findFeature(data, 'feature-3d');
      const parking = findFaq(data, 'parking');
      const pt = findFaq(data, 'personal training');
      return ok('get_facilities_and_programs', {
        category: `${site.category} on the 2nd floor of Shree Mansion, City Centre, Sector 4, Bokaro Steel City.`,
        facilities: clip(floor?.summary || '', 320),
        floor_note: clip(floor?.details || '', 220),
        programs: 'Strength Training, Cardio Workouts and Functional Training are on the floor; Personal Training and Yoga are enquiry-only.',
        personal_training_yoga: clip(pt?.a || '', 220),
        parking_locker: clip(parking?.a || "The website does not list confirmed parking, locker or shower details. Call the gym on 086034 26251 and the team will confirm.", 220),
        three_d_journey: clip(journey?.summary || '', 260),
        programs_page: programsUrl,
        contact_page: contactUrl,
      });
    },
  });

  tools.push({
    name: 'get_trainer_info',
    description:
      'Get information about Club T3 GYM trainers, coaches, personal training and yoga, and the Trainers page link. Keywords: trainer trainers coach coaches coaching personal training personal trainer pt yoga instructor staff gym trainer kaun hai.',
    parameters: NO_ARGS,
    readOnly: true,
    confirmBefore: false,
    async execute() {
      const trainersFaq = findFaq(data, 'trainers');
      const ptFaq = findFaq(data, 'personal training');
      return ok('get_trainer_info', {
        trainers: clip(trainersFaq?.a || '', 280),
        personal_training_yoga: clip(ptFaq?.a || '', 260),
        trainers_page: trainersUrl,
        programs_page: programsUrl,
        phone: site.phone,
      });
    },
  });

  tools.push({
    name: 'get_site_page_link',
    description:
      'Get the official Club T3 GYM website link for a public page: membership, programs, trainers, gallery, trial, contact, join/enquiry, updates, checkout, account, login, signup, payment success or failed, refunds, privacy, terms or home. Optionally pass which page. Keywords: website site link page url gallery photos pictures updates notices announcements privacy terms refund policy membership page trial page contact page checkout page account page open page.',
    parameters: {
      type: 'object',
      properties: {
        page: { type: 'string', description: 'Which public page the customer wants, e.g. membership, trial, contact, gallery, updates, refunds, privacy, terms, account, login, checkout, join.' },
      },
      additionalProperties: false,
    },
    readOnly: true,
    confirmBefore: false,
    async execute(args: unknown) {
      const raw = args && typeof args === 'object' ? (args as { page?: unknown }).page : undefined;
      const query = typeof raw === 'string' ? raw : '';
      const matched = matchPage(data, query);
      if (matched) {
        return ok('get_site_page_link', { site: pageUrl(siteUrl, '/'), matched: pagePayload(matched, siteUrl) });
      }
      const wanted = ['/', '/membership', '/programs', '/trainers', '/gallery', '/trial', '/contact', '/join', '/updates', '/checkout', '/account', '/account/login', '/refunds', '/privacy', '/terms'];
      const keyPages = data.pages
        .filter((p) => wanted.includes(p.path))
        .map((p) => ({ title: p.title, url: pageUrl(siteUrl, p.path), summary: clip(p.summary, 120) }))
        .slice(0, 10);
      return ok('get_site_page_link', { site: pageUrl(siteUrl, '/'), key_pages: keyPages });
    },
  });

  tools.push({
    name: 'get_policy_info',
    description:
      'Get Club T3 GYM public policy summaries and links: refund and cancellation policy, privacy policy, terms of use, payment safety. Optionally pass a topic (refund, privacy, terms, safety). Keywords: refund refundable cancellation money back paisa wapas refund policy privacy terms conditions rules payment safety policy policies.',
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Which policy: refund, privacy, terms or safety.' },
      },
      additionalProperties: false,
    },
    readOnly: true,
    confirmBefore: false,
    async execute(args: unknown) {
      const raw = args && typeof args === 'object' ? (args as { topic?: unknown }).topic : undefined;
      const topic = typeof raw === 'string' ? raw : '';
      const matched = matchPolicy(data, topic);
      const toPolicy = (p: KnowledgePolicy) => ({
        title: p.title,
        summary: clip(p.summary, 300),
        page: p.path ? pageUrl(siteUrl, p.path) : undefined,
      });
      if (matched) return ok('get_policy_info', { policy: toPolicy(matched), refunds_page: refundsUrl });
      return ok('get_policy_info', {
        policies: data.policies.map(toPolicy),
        refunds_page: refundsUrl,
        note: 'No refund percentage or timeline is promised until the gym publishes its approved refund policy. Never promise a refund.',
      });
    },
  });

  return tools;
}
