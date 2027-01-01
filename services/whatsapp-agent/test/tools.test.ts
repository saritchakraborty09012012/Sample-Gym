import { describe, expect, it } from 'vitest';
import { createSupportTools } from '../src/tools.ts';
import { loadKnowledgeData } from '../src/knowledge-data.ts';

const SITE = 'https://club-t3-gym.vercel.app';
const data = loadKnowledgeData();
const tools = createSupportTools(data, SITE);
const byName = new Map(tools.map((t) => [t.name, t]));

const EXPECTED_TOOLS = [
  'get_membership_plans',
  'get_gym_timings',
  'get_location',
  'get_free_trial_info',
  'get_contact_info',
  'get_payment_help',
  'get_member_account_help',
  'get_facilities_and_programs',
  'get_trainer_info',
  'get_site_page_link',
  'get_policy_info',
];

describe('support tools', () => {
  it('exposes exactly the read-only, no-confirmation support tool set', () => {
    expect(tools.map((t) => t.name)).toEqual(EXPECTED_TOOLS);
    for (const t of tools) {
      expect(t.readOnly, t.name).toBe(true);
      expect(t.confirmBefore, t.name).toBe(false);
      expect(t.description.length, t.name).toBeGreaterThan(40);
      expect(t.parameters, t.name).toMatchObject({ type: 'object' });
    }
  });

  it('only accepts the optional page/topic arguments (no free-form query or identifiers)', () => {
    expect(Object.keys((byName.get('get_site_page_link')!.parameters as { properties: object }).properties)).toEqual(['page']);
    expect(Object.keys((byName.get('get_policy_info')!.parameters as { properties: object }).properties)).toEqual(['topic']);
    for (const name of EXPECTED_TOOLS.filter((n) => n !== 'get_site_page_link' && n !== 'get_policy_info')) {
      expect((byName.get(name)!.parameters as { properties: object }).properties, name).toEqual({});
    }
  });

  it('every tool executes successfully with empty args and never exposes admin/internal or payment-record data', async () => {
    for (const t of tools) {
      const res = await t.execute({});
      expect(res.ok, t.name).toBe(true);
      expect(res.toolName).toBe(t.name);
      const text = JSON.stringify(res.data);
      expect(text, t.name).not.toMatch(/admin dashboard|SUPABASE|RAZORPAY_KEY|razorpay_plan_map|account_registry|payments table/i);
    }
  });

  it('get_membership_plans returns the three published plans with prices and the membership link', async () => {
    const res = await byName.get('get_membership_plans')!.execute({});
    const d = res.data as { plans: { name: string; price_inr: number; duration_months: number }[]; membership_page: string };
    expect(d.plans).toEqual([
      expect.objectContaining({ name: 'Ignite', price_inr: 1499, duration_months: 1 }),
      expect.objectContaining({ name: 'Momentum', price_inr: 3999, duration_months: 3 }),
      expect.objectContaining({ name: 'Elite', price_inr: 11999, duration_months: 12 }),
    ]);
    expect(d.membership_page).toBe(`${SITE}/membership`);
  });

  it('get_gym_timings and get_location return the published facts', async () => {
    const timings = (await byName.get('get_gym_timings')!.execute({})).data as Record<string, unknown>;
    expect(String(timings.timings)).toMatch(/Monday to Saturday, 6:00 AM to 9:30 PM/);
    expect(String(timings.timings)).toMatch(/Closed on Sunday/);
    const loc = (await byName.get('get_location')!.execute({})).data as Record<string, unknown>;
    expect(String(loc.address)).toContain('Shree Mansion');
    expect(String(loc.address)).toContain('Sector 4, Bokaro Steel City');
    expect(String(loc.plus_code)).toContain('M49R+8W');
  });

  it('get_payment_help is public how-to only and always points record checks to the login wall', async () => {
    const d = (await byName.get('get_payment_help')!.execute({})).data as Record<string, unknown>;
    const text = JSON.stringify(d);
    expect(text).toContain('log in to see');
    expect(String(d.checkout_page)).toBe(`${SITE}/checkout`);
    expect(String(d.account_page)).toBe(`${SITE}/account`);
    expect(text).toMatch(/UPI|card|net/i);
    expect(text).toMatch(/never asks for OTP/i);
    expect(text).not.toMatch(/Razorpay/i);
  });

  it('get_member_account_help covers signup, login and forgot password', async () => {
    const d = (await byName.get('get_member_account_help')!.execute({})).data as Record<string, unknown>;
    expect(String(d.login_page)).toBe(`${SITE}/account/login`);
    expect(String(d.signup_page)).toBe(`${SITE}/account/signup`);
    expect(String(d.forgot_password)).toMatch(/Forgot password/i);
    expect(String(d.important)).toContain('log in to see');
  });

  it('get_site_page_link resolves recognized pages and falls back to key public pages', async () => {
    const trial = (await byName.get('get_site_page_link')!.execute({ page: 'trial' })).data as {
      site: string;
      matched?: { url: string; path: string };
    };
    expect(trial.site).toBe(`${SITE}/`);
    expect(trial.matched?.url).toBe(`${SITE}/trial`);

    const refunds = (await byName.get('get_site_page_link')!.execute({ page: 'refund policy' })).data as {
      matched?: { path: string };
    };
    expect(refunds.matched?.path).toBe('/refunds');

    const fallback = (await byName.get('get_site_page_link')!.execute({ page: 'something-unknown' })).data as {
      matched?: unknown;
      key_pages: { url: string }[];
    };
    expect(fallback.matched).toBeUndefined();
    expect(fallback.key_pages.length).toBeGreaterThan(3);
    for (const p of fallback.key_pages) expect(p.url.startsWith(`${SITE}/`)).toBe(true);
  });

  it('get_policy_info returns policy summaries + public links and the no-refund-promise note', async () => {
    const refund = (await byName.get('get_policy_info')!.execute({ topic: 'refund' })).data as {
      policy?: { title: string; summary: string; page?: string };
    };
    expect(refund.policy?.page).toBe(`${SITE}/refunds`);
    expect(refund.policy?.summary).toMatch(/No refund percentage/);

    const privacy = (await byName.get('get_policy_info')!.execute({ topic: 'privacy' })).data as {
      policy?: { page?: string };
    };
    expect(privacy.policy?.page).toBe(`${SITE}/privacy`);

    const all = (await byName.get('get_policy_info')!.execute({})).data as {
      policies: { page?: string }[];
      note: string;
    };
    expect(all.policies.length).toBeGreaterThanOrEqual(3);
    expect(all.note).toMatch(/No refund percentage or timeline/);
  });

  it('never leaks unknown parking/locker/shower claims as confirmed', async () => {
    const d = (await byName.get('get_facilities_and_programs')!.execute({})).data as { parking_locker: string };
    expect(d.parking_locker).toMatch(/does not list confirmed parking, locker or shower/i);
    expect(d.parking_locker).toContain('086034 26251');
  });

  it('tool descriptions include Hinglish keywords so BM25 selects the right tool', () => {
    expect(byName.get('get_membership_plans')!.description).toMatch(/kitne ka/i);
    expect(byName.get('get_gym_timings')!.description).toMatch(/kab/i);
    expect(byName.get('get_location')!.description).toMatch(/kaha kahan/i);
    expect(byName.get('get_free_trial_info')!.description).toMatch(/trial/i);
    expect(byName.get('get_payment_help')!.description).toMatch(/payment kaise/i);
    expect(byName.get('get_member_account_help')!.description).toMatch(/password bhool gaya/i);
  });
});
