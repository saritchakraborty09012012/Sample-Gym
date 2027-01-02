import type { RoleGuideConfig } from './knowledge';
import { containsPublicAdminLeak, containsSecretLeak } from './security';
import type { GuideAction, GuideEmotion, GuideReply, GuideRole } from './types';

export type DeterministicAnswer = (GuideReply & { startTour?: boolean }) | null;

export type DeterministicContext = {
  role: GuideRole;
  /** Role-sanitised current path (for non-admins /admin is mapped to /). */
  path: string;
  question: string;
  config: RoleGuideConfig;
  /** The browser is literally on /admin, but the server-verified role is guest/member. Never grants admin scope. */
  staffLoginPage: boolean;
};

type Ctx = DeterministicContext;

type Rule = {
  re: RegExp;
  roles?: GuideRole[];
  when?: (ctx: Ctx) => boolean;
  build: (ctx: Ctx) => GuideReply | (GuideReply & { startTour: true }) | null;
};

function show(ctx: Ctx, targetId: string, durationMs = 4200): GuideAction[] {
  const target = ctx.config.targets.get(targetId);
  const actions: GuideAction[] = [];
  if (target && target.path !== ctx.path) actions.push({ type: 'NAVIGATE', path: target.path });
  if (target) actions.push({ type: 'HIGHLIGHT', targetId, durationMs });
  return actions;
}

function showMany(ctx: Ctx, targetIds: string[], durationMs = 3200): GuideAction[] {
  const actions: GuideAction[] = [];
  for (const id of targetIds) {
    const t = ctx.config.targets.get(id);
    if (!t) continue;
    if (t.path !== ctx.path && !actions.some((a) => a.type === 'NAVIGATE' && a.path === t.path)) {
      actions.push({ type: 'NAVIGATE', path: t.path });
    }
    actions.push({ type: 'HIGHLIGHT', targetId: id, durationMs });
  }
  return actions.slice(0, 3);
}

/** Highlights the public staff sign-in card fields for a non-admin (no admin scope, no admin knowledge). */
function showSignInFields(ctx: Ctx, targetIds: string[], durationMs = 3600): GuideAction[] {
  return targetIds.slice(0, 3).map((targetId) => ({ type: 'HIGHLIGHT' as const, targetId, durationMs }));
}

function make(reply: string, actions: GuideAction[], emotion: GuideEmotion = 'point'): GuideReply {
  return { reply, emotion, actions };
}

const TOUR_REPLY = (): GuideReply & { startTour: true } => ({
  reply: "Let's do the guided tour. I'll move around the site and highlight every feature one by one - pause, skip or stop anytime from the tour bar.",
  emotion: 'wave',
  actions: [],
  startTour: true,
});

/** Page-aware "what is this page / help me / stuck" answers, one entry per public route. */
const PAGE_HELP: Record<string, { text: string; targets: string[] }> = {
  '/': { text: "You're on the Home page. I'm highlighting the 3D journey, the programs overview and membership plans - tap Tour in the header for the full walkthrough.", targets: ['home-journey-stage', 'home-programs', 'home-plans'] },
  '/programs': { text: "You're on the Programs page: strength, cardio, functional zones plus enquiry-only personal training and yoga. I'm highlighting the program list.", targets: ['programs-list'] },
  '/membership': { text: "You're on Membership. Compare Ignite, Momentum and Elite in the highlighted plans, then expand the FAQs below.", targets: ['membership-plans', 'membership-faq'] },
  '/trainers': { text: "You're on the Trainers page. Profiles appear only after gym verification; I'm highlighting the list.", targets: ['trainers-list'] },
  '/gallery': { text: "You're on the Gallery page with in-house 3D views and owner-supplied stills. Tap any image to enlarge it.", targets: ['gallery-grid'] },
  '/trial': { text: "You're on the Free Trial page. Check the trial steps first, then fill the highlighted form; the gym confirms your slot directly.", targets: ['trial-info', 'trial-form'] },
  '/contact': { text: "You're on Contact. I'm highlighting the address and hours, the map and the enquiry form.", targets: ['contact-info', 'contact-map', 'contact-form'] },
  '/join': { text: "You're on Membership Enquiry. Fill the highlighted form for a callback - no payment is collected here.", targets: ['join-enquiry'] },
  '/updates': { text: "You're on Updates. Check the highlighted feed for the gym's latest notices before visiting.", targets: ['updates-feed'] },
  '/checkout': { text: "You're on Checkout. Choose a plan and enter your details in the form, check the order summary, then continue to the secure payment window.", targets: ['checkout-form', 'checkout-summary'] },
  '/account': { text: "This is the Member account page. Sign in with the email the gym added for you to see your plan, bills and payment history.", targets: ['account-login-form'] },
  '/account/login': { text: "This is the Member Login page. Enter the gym-added email and your password; use Forgot password if you need a reset.", targets: ['account-login-form'] },
  '/account/signup': { text: "This is the Member Sign-up page. Create a password using the email the gym already added to its registry.", targets: ['account-signup-form'] },
  '/payment/success': { text: "This is the payment confirmation page. It checks the order with the server and shows a phone-style receipt for a verified captured UPI payment.", targets: ['payment-receipt'] },
  '/payment/failed': { text: "This page shows that a payment was not completed, so no membership is activated. You can retry from Membership or call the gym with your order reference.", targets: ['payment-receipt'] },
  '/refunds': { text: "This is the Refund and Cancellation Policy page. Approved terms are shown here once published; no fixed entitlement is promised before then.", targets: ['refund-policy'] },
  '/terms': { text: "This is the Terms of Use page, including website rules and server-side membership activation.", targets: ['terms-content'] },
  '/privacy': { text: "This is the Privacy Policy page explaining how enquiry, trial and payment details are handled.", targets: ['privacy-content'] },
};

/** Safe description of the public staff sign-in card for non-admins on /admin (never leaks admin internals). */
export const STAFF_LOGIN_REPLY =
  "You're on the sign-in page for gym staff. If you're staff, enter your staff email and password in the highlighted fields and tap Sign in - Forgot password sits just above. If you're a member, use Member Login to open your account instead.";

/**
 * Grounded reply for the visible staff sign-in card. Used by the local page rule and as the safe fallback when a
 * non-admin on /admin asks about their screen but the vision reply fails or mentions admin-only wording.
 */
export function staffLoginScreenReply(): GuideReply {
  const actions: GuideAction[] = ['staff-login-email', 'staff-login-password', 'staff-login-submit'].map(
    (targetId) => ({ type: 'HIGHLIGHT' as const, targetId, durationMs: 4200 }),
  );
  return make(STAFF_LOGIN_REPLY, actions);
}

/**
 * Non-admin on the /admin route: the page is a public sign-in card for gym staff. Guide the visible form only,
 * without revealing or describing any admin internals, and never grant admin scope.
 */
const STAFF_LOGIN_PAGE_RULES: Rule[] = [
  {
    re: /\b(tour|walkthrough|take me around|guide me|help|stuck|what is (on )?(this|the) (page|screen)|where am i|what can i do here|what should i do|how (do|can) i (sign|log) ?in|how does this (page )?work|show me)\b/i,
    when: (c) => c.staffLoginPage && c.role !== 'admin',
    build: () => staffLoginScreenReply(),
  },
  {
    re: /\b(forgot|reset|trouble with|can'?t (access|sign|log))\b.{0,25}\b(password|sign ?in|log ?in|account)\b|\bpassword (help|lost|reset|not working)\b/i,
    when: (c) => c.staffLoginPage && c.role !== 'admin',
    build: (c) =>
      make(
        'Tap Forgot password just above the password field to get a reset link on your staff email. If you are a member trying to reach your plan or bills, use Member Login instead.',
        showSignInFields(c, ['staff-login-forgot', 'staff-login-password'], 4200),
      ),
  },
];

const ADMIN_RULES: Rule[] = [
  {
    re: /\b(tour|walkthrough|take me around|show me every)\b/i,
    roles: ['admin'],
    build: TOUR_REPLY,
  },
  {
    re: /\b(mechanic|system check|health check|run.*check|check.*system|cron|ai summary)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Open the Mechanic tab and press Run system check - I'm pointing to it now. It checks 12 areas daily and on demand, applies only safe fixes, and explains anything else in plain language.",
      showMany(c, ['admin-tab-mechanic', 'admin-mechanic-run'], 4200),
    ),
  },
  {
    re: /\b(offline payment|record.*payment|cash payment|desk payment|collected at the desk)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Use Record offline payment in the Payments tab for cash, UPI or card taken at the desk. It is audited and activates the member's plan.",
      showMany(c, ['admin-tab-payments', 'admin-payments-record'], 4200),
    ),
  },
  {
    re: /\b(add|remove|restore)\b.{0,18}\bmember\b|\b(new member|member email|member registry)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "In the Members tab, add the gym-approved email so the member can sign up, or remove and restore an account within the 30-day window.",
      /\b(add|new|register|invite)\b/i.test(c.question) ? showMany(c, ['admin-tab-members', 'admin-members-add'], 4200) : show(c, 'admin-tab-members'),
    ),
  },
  {
    re: /\b(publish|announcement|popup|banner|new update|updates tab)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Use New update in the Updates tab to publish an announcement as a popup, banner, both or page, with optional scheduling.",
      showMany(c, ['admin-tab-updates', 'admin-updates-new'], 4200),
    ),
  },
  {
    re: /\b(guide log|recent guide|chat log|fallback|guardrail)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Recent Guide questions appear in the Mechanic tab with role, model, cache, guardrail and fallback flags.",
      showMany(c, ['admin-tab-mechanic', 'admin-mechanic-guide-logs'], 4200),
    ),
  },
  {
    re: /\b(failed|pending|refunded|refund|captured)\b.{0,30}\bpayment|\bpayment\b.{0,30}\b(failed|pending|refund)/i,
    roles: ['admin'],
    build: (c) => make(
      "Check the Payments tab for captured, pending, failed and refunded entries with gateway references. Refunds are started from Memberships by admins with refund permission.",
      show(c, 'admin-tab-payments'),
    ),
  },
  {
    re: /\b(permission|staff admin|add admin|super admin|reset password)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Super admins add staff admins, tick their permissions and send password-reset emails in the Admins tab. Changes take effect on the server.",
      show(c, 'admin-tab-admins'),
    ),
  },
  {
    re: /\b(audit|webhook)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "The Audit log tab shows recent admin actions and payment webhook ledger rows.",
      show(c, 'admin-tab-audit'),
    ),
  },
  {
    re: /\b(export|csv|download data)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "CSV exports are in the Overview export panel for the data tabs your account can view.",
      show(c, 'admin-export'),
    ),
  },
  {
    re: /\b(edit plan|plan price|change price|offers?|promo)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Manage plan prices, durations and visibility in the Plans tab, and promotional offers with validity dates in the Offers tab.",
      showMany(c, ['admin-tab-plans', 'admin-tab-offers'], 3600),
    ),
  },
  {
    re: /\b(trainer|gallery|photo|image upload)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Trainer profiles go public only when verified and active; gallery items only when approved. Both are managed in their own tabs.",
      show(c, /\bgallery\b/i.test(c.question) ? 'admin-tab-gallery' : 'admin-tab-trainers'),
    ),
  },
  {
    re: /\b(leads|trials|enquiries)\b/i,
    roles: ['admin'],
    build: (c) => make(
      "Website form requests are in the Leads, Trials and Enquiries tabs, where you can update statuses and add notes where available.",
      show(c, /\btrial/i.test(c.question) ? 'admin-tab-trials' : /\benquir/i.test(c.question) ? 'admin-tab-enquiries' : 'admin-tab-leads'),
    ),
  },
  {
    re: /\b(what is (on )?(this|the) (page|admin|dashboard)|what can i do here|where am i|show me around|how does this (page )?work|help me here|stuck)\b/i,
    roles: ['admin'],
    when: (c) => c.path === '/admin' || c.path.startsWith('/admin/'),
    build: (c) => make(
      "You're on the Admin dashboard. Use this horizontal row of tabs to switch sections, or tap Tour in the header for a step-by-step walkthrough of every admin and public feature.",
      show(c, 'admin-tabs', 4800),
    ),
  },
];

const MEMBER_RULES: Rule[] = [
  {
    re: /\b(tour|walkthrough|take me around|show me every)\b/i,
    roles: ['member'],
    build: TOUR_REPLY,
  },
  {
    re: /\b(payment history|past payment|bills|invoices|receipts)\b/i,
    roles: ['member'],
    build: (c) => make(
      "Your past payments and bills are in the highlighted section with date, plan, amount, mode, status and reference.",
      show(c, 'account-bills'),
    ),
  },
  {
    re: /\b(current plan|my plan|my membership|membership details|expiry|valid until)\b/i,
    roles: ['member'],
    build: (c) => make(
      "Your current plan, status, start date, validity and amount paid are in the highlighted Current plan card.",
      show(c, 'account-current-plan'),
    ),
  },
  {
    re: /\b(upcoming payment|next payment|renewal|auto-?pay|cancel auto-?pay)\b/i,
    roles: ['member'],
    build: (c) => make(
      "Nearest renewal date, amount and auto-pay controls are in the highlighted card. Cancelling auto-pay stops future charges; your plan stays active until the paid period ends.",
      show(c, 'account-upcoming-payment'),
    ),
  },
  {
    re: /\b(membership history|all memberships|past membership)\b/i,
    roles: ['member'],
    build: (c) => make(
      "Every membership linked to your account, with dates, status and any pending plan change request, is highlighted now.",
      show(c, 'account-memberships'),
    ),
  },
  {
    re: /\b(facilities|included)\b/i,
    roles: ['member'],
    build: (c) => make(
      "Facilities included with your current plan are listed in the highlighted card.",
      show(c, 'account-facilities'),
    ),
  },
  {
    re: /\b(my profile|update.*(name|phone)|edit profile)\b/i,
    roles: ['member'],
    build: (c) => make(
      "Update your full name and mobile number in the highlighted Profile form. Email and date of birth are set by the gym desk.",
      show(c, 'account-profile'),
    ),
  },
  {
    re: /\b(buy|renew|switch|change|request)\b.{0,25}\b(plan|membership)|\bplans & membership\b/i,
    roles: ['member'],
    build: (c) => make(
      "Buy, renew or switch a plan in the highlighted section. If online payment is not enabled, request a plan and pay at the gym desk.",
      show(c, 'account-plans'),
    ),
  },
  {
    re: /\b(what is (on )?(this|the) (page|account)|what can i do here|where am i|show me around|help me here|how does this (page )?work|stuck)\b/i,
    roles: ['member'],
    when: (c) => c.path === '/account' || c.path.startsWith('/account/'),
    build: (c) => make(
      "You're in your member account. I'm highlighting your current plan, upcoming payment and bills - tap Tour in the header for the complete walkthrough.",
      showMany(c, ['account-current-plan', 'account-upcoming-payment', 'account-bills'], 3200),
    ),
  },
];

const PUBLIC_RULES: Rule[] = [
  {
    re: /\b(tour|walkthrough|take me around|show me every|guide me through)\b/i,
    build: TOUR_REPLY,
  },
  {
    re: /^(hi|hello|hey|namaste|good (morning|afternoon|evening)|yo)( there| t3| guide)?[\s!,.?]*$/i,
    build: () => make(
      "Hi! Need help with anything? Just ask about plans, timings, trials, payments or any page - stuck? Tap Tour and I'll guide you step by step.",
      [],
      'wave',
    ),
  },
  {
    re: /^(thanks|thank you|thx|appreciate it|great help|ok(ay)? thanks)( so much| a lot)?[\s!,.?]*$/i,
    build: () => make("You're welcome! Need anything else? Just ask - or tap Tour if you're stuck and I'll show you around.", [], 'wave'),
  },
  {
    // Account / billing questions come before generic "where" so "where can I see my bills?" is not read as an address question.
    re: /\b(my (membership|plan|payment|bill|receipt)|payment history|past payments|bills)\b/i,
    build: (c) => c.role === 'member'
      ? make('Your past payments and bills are in the highlighted section of your member account.', show(c, 'account-bills'))
      : make('Sign in to your member account to see your current plan, membership details, bills and payment history. Accounts use the email the gym added for you.', show(c, 'account-login-form')),
  },
  {
    re: /\b(timings?|hours|sunday|holidays?|open(ing)? (hours|time|timings?)|are you open|is (the gym|it) open|when (are you|is the gym|do you) open|when do you close|closing time|close[sd]? (on|at))\b/i,
    build: (c) => make(
      'Monday to Saturday, 6:00 AM to 9:30 PM. The gym is closed on Sunday; hours may differ on public holidays.',
      show(c, 'contact-info'),
    ),
  },
  {
    re: /\b(address|location|located|directions?|map|landmark|shree mansion|kisna|plus code|bokaro|where (is|are|'s|to find|to reach|exactly)|how (do|can) i (get|reach|find) (you|the gym|it))\b/i,
    // D-050: "where is the privacy policy?" is a policy question, not an address question.
    when: (c) => !/\b(privacy|terms|refund|cancellation|policy)\b/i.test(c.question),
    build: (c) => make(
      '2nd Floor, Shree Mansion, Plot no. A/17, City Centre, Sector 4, Bokaro Steel City (above Kisna Jewellers; plus code M49R+8W).',
      showMany(c, /\b(map|directions?|reach)\b/i.test(c.question) ? ['contact-info', 'contact-map'] : ['contact-info'], 3600),
    ),
  },
  {
    re: /\b(price|prices|cost|costs|fee|fees|charge|charges|how much|ignite|momentum|elite|membership plans?|plans? (and|&) (price|prices|cost|fees)|what plans?)\b/i,
    build: (c) => make(
      'Ignite is Rs 1,499 for 1 month, Momentum is Rs 3,999 for 3 months and Elite is Rs 11,999 for 12 months. Every plan includes full floor access.',
      show(c, 'membership-plans', 4800),
    ),
  },
  {
    re: /\b(free trial|trial|try the gym|first session|book a visit|demo)\b/i,
    build: (c) => make(
      'Request a free trial online or by phone/WhatsApp on 086034 26251. Trial availability and the exact slot are confirmed by the gym directly.',
      show(c, 'trial-form', 4600),
    ),
  },
  {
    re: /\b(refund|cancellation|cancel my|money back)\b/i,
    build: (c) => make(
      "The gym's approved refund and cancellation policy appears on the Refund Policy page when published; no percentage or timeline is promised before then. For a payment question, call the gym with your reference.",
      show(c, 'refund-policy'),
    ),
  },
  {
    re: /\b(card (details?|number|entry|preview)|enter.*card|cvv|otp|pin)\b/i,
    build: (c) => make(
      "Enter real card, UPI or net-banking details only in the secure hosted payment window after you tap Continue to payment. The animated card on checkout has no input fields and never collects card data.",
      show(c, 'checkout-card-preview', 4600),
    ),
  },
  {
    re: /\b(money (was )?deducted|payment (pending|not confirmed|failed|not active)|order.*pending)\b/i,
    build: (c) => make(
      'Keep the payment success page open - it checks the status automatically. If it still is not confirmed, call the gym on 086034 26251 with your order reference.',
      show(c, 'payment-receipt'),
    ),
  },
  {
    re: /\b(auto-?pay|recurring|mandate|subscription)\b/i,
    build: (c) => c.role === 'member'
      ? make('Signed-in members can set up auto-pay on eligible plans and cancel it from their account. Your membership stays active until the paid period ends.', show(c, 'account-upcoming-payment'))
      : make('Signed-in members can enable auto-pay on eligible plans at checkout and cancel it later from their member account. Availability depends on the plan and gateway setup.', show(c, 'account-login-form')),
  },
  {
    re: /\b(pay online|online payment|checkout|upi|net banking|netbanking|payment method|how do i pay|pay fees)\b/i,
    build: (c) => make(
      'Choose a plan at checkout, enter your details and continue to the secure payment window for card, UPI or net banking. Your membership activates only after the server verifies the payment.',
      show(c, 'checkout-form', 4600),
    ),
  },
  {
    re: /\b(forgot password|create account|sign up|signup|member login|log in|sign in)\b/i,
    build: (c) => /\b(create|sign ?up|new member)\b/i.test(c.question)
      ? make('Create your member password using the email the gym already added to its registry. If your email is not recognised, ask the gym desk to add it.', show(c, 'account-signup-form'))
      : make('Sign in with the email the gym added for you and your password. Forgot your password? Use the Forgot password link.', show(c, 'account-login-form')),
  },
  {
    re: /\b(trainer|coach|personal training|yoga)\b/i,
    build: (c) => make(
      'Trainer profiles are published only after the gym verifies them. Personal training and yoga are enquiry-only; ask the gym directly about current packages and timings.',
      show(c, /\b(personal training|yoga)\b/i.test(c.question) ? 'programs-list' : 'trainers-list'),
    ),
  },
  {
    re: /\b(program|programmes|strength|cardio|functional|turf|studio|zones)\b/i,
    build: (c) => make(
      'Strength Training, Cardio Workouts and Functional Training are on the floor; Personal Training and Yoga are enquiry-only.',
      show(c, 'programs-list'),
    ),
  },
  {
    re: /\b(gallery|photos|pictures|see inside|look inside)\b/i,
    build: (c) => make('Browse the in-house 3D reconstructions and owner-supplied walkthrough stills in the highlighted gallery.', show(c, 'gallery-grid')),
  },
  {
    re: /\b(updates|announcement|notice|notices|news|holiday)\b/i,
    build: (c) => make('Check the highlighted Updates feed for announcements and schedule notes published by the gym.', show(c, 'updates-feed')),
  },
  {
    re: /\b(enquir|callback|call me|join the gym)\b/i,
    build: (c) => make('Share your name, mobile number and optional goal in the highlighted enquiry form and the gym team will call you back.', show(c, 'join-enquiry')),
  },
  {
    re: /\b(contact|phone|whatsapp|instagram|email address|phone number|contact number|your (number|email|phone)|call (the gym|you|us)|how (do|can) i (call|contact|reach))\b/i,
    build: (c) => make('Call or WhatsApp 086034 26251 during opening hours, use the Contact form, or follow @clubt3gym.sec4 on Instagram.', show(c, 'contact-form')),
  },
  {
    re: /\b(parking|locker|shower|changing room|amenities)\b/i,
    build: (c) => make("The website does not list confirmed parking, locker or shower details, so I won't guess. Call the gym on 086034 26251 and the team will confirm.", show(c, 'contact-info')),
  },
  {
    // D-050: "the screen is black / nothing is showing" - practical steps instead of guessing or navigating away.
    re: /\b(screen|display|page)\b.{0,60}\b(black|blank|empty|frozen|freezed|not loading)\b|\b(black|blank|empty)\b.{0,30}\b(screen|display|page)\b|\b(kuchh?|kuch)\b.{0,25}\b(dikh|dikha|dikhai|aa)\b.{0,20}\b(nahi|nahin|nhi|na)\b|\b(dikh|dikha|dikhai)\b.{0,15}\b(nahi|nahin|nhi)\b.{0,15}\b(rha|raha|rahi|rhi|rhe)\b|\b(kuchh?|kuch)\b.{0,15}\b(nahi|nahin|nhi)\b.{0,15}\b(dikh|dikha|dikhai|aa)\b|\bnothing (is |appears? )?(showing|visible)\b|\bnot (showing|visible)\b/i,
    build: () => make(
      "If the screen looks black or empty: refresh the page once - the 3D journey loads in the background and can take a moment. If 3D is not available on this device, a lighter static version of the Home story shows instead. Still stuck? Call or WhatsApp 086034 26251.",
      [],
      'thinking',
    ),
  },
  {
    // D-050: the common "where is the 3D journey" question - instant grounded answer instead of waiting on the model.
    re: /\b(3d|3-d|3 d|three[- ]d)\b|\bjourney\b/i,
    build: (c) => make(
      'The Home page opens with an original in-house 3D journey: a night flight over Bokaro to Shree Mansion, up the stairs and through the gym doors into the turf, strength and cardio zones. It is an approximate reconstruction built from an owner-supplied walkthrough - scroll slowly on the highlighted stage to move through it.',
      show(c, 'home-journey-stage'),
    ),
  },
  {
    re: /\b(privacy|terms of use|terms and conditions)\b/i,
    build: (c) => /\bprivacy\b/i.test(c.question)
      ? make('Read the highlighted Privacy Policy for how form and payment details are handled.', show(c, 'privacy-content'))
      : make('Read the highlighted Terms of Use for website rules and membership activation.', show(c, 'terms-content')),
  },
  {
    re: /\b(what is (on )?(this|the) (page|screen|site)|what can i do here|where am i|show me around|how does this page work|need help|help me( here| with this page)?|i(?:'m| am) (stuck|confused)|stuck (here|on this page))\b/i,
    build: (c) => {
      const page = PAGE_HELP[c.path];
      if (!page) return null;
      return make(page.text, showMany(c, page.targets, 3200));
    },
  },
];

const ALL_RULES: Rule[] = [...STAFF_LOGIN_PAGE_RULES, ...ADMIN_RULES, ...MEMBER_RULES, ...PUBLIC_RULES];

/** Targets that only the non-admin sign-in page rule may highlight (the visible login card fields). */
const SIGN_IN_ONLY_TARGETS = new Set(['staff-login-email', 'staff-login-password', 'staff-login-submit', 'staff-login-forgot']);

/**
 * Fast, grounded, action-driven answers for common questions (D-047).
 * Never invents facts, never returns admin knowledge to non-admins, and returns null for open-ended
 * questions so the LLM can handle those.
 */
export function tryDeterministicAnswer(ctx: Ctx): DeterministicAnswer {
  const question = ctx.question.trim();
  for (const rule of ALL_RULES) {
    if (rule.roles && !rule.roles.includes(ctx.role)) continue;
    if (rule.when && !rule.when(ctx)) continue;
    if (!rule.re.test(question)) continue;
    let built: GuideReply | (GuideReply & { startTour: true }) | null;
    try {
      built = rule.build(ctx);
    } catch {
      built = null;
    }
    if (!built) continue;
    if (containsSecretLeak(built.reply)) continue;
    if (ctx.role !== 'admin' && containsPublicAdminLeak(built.reply)) continue;
    // Every action must be inside this role's verified policy. The only exception is the staff sign-in
    // card fields, which only a non-admin literally standing on /admin may have highlighted.
    const safe = built.actions.every((a) => {
      if (a.type === 'NAVIGATE') return ctx.config.paths.has(a.path);
      if (ctx.config.targets.has(a.targetId)) return true;
      return ctx.staffLoginPage && ctx.role !== 'admin' && SIGN_IN_ONLY_TARGETS.has(a.targetId);
    });
    if (!safe) continue;
    return built;
  }
  return null;
}
