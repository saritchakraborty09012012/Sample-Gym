import publicTourRaw from './data/public-tour-steps.json';
import type { GuideRole, GuideTourStep } from './types';

type RawTourStep = GuideTourStep & { skipForMember?: boolean };
type RawTourDoc = { version: string; public: RawTourStep[]; member: RawTourStep[] };
type RawAdminTourDoc = { version: string; admin: RawTourStep[] };

const publicDoc = publicTourRaw as unknown as RawTourDoc;

let adminDocPromise: Promise<RawAdminTourDoc> | null = null;
async function loadAdminTour(): Promise<RawAdminTourDoc> {
  if (!adminDocPromise) {
    // Admin-only tour steps are loaded on the server only after the role is verified as admin.
    adminDocPromise = import('./data/admin-tour-steps.json').then(
      (mod) => ((mod as { default?: unknown }).default ?? mod) as RawAdminTourDoc,
    );
  }
  return adminDocPromise;
}

function clean(steps: RawTourStep[]): GuideTourStep[] {
  return steps.map(({ skipForMember: _skip, ...step }) => step);
}

/**
 * Builds the role-scoped hand-holding tour for the verified role.
 * Guests get the public feature tour; members get their account features first then public ones;
 * admins get their admin features first then the public site tour.
 */
export async function getTourSteps(role: GuideRole): Promise<GuideTourStep[]> {
  if (role === 'admin') {
    const doc = await loadAdminTour();
    return [...clean(doc.admin), ...clean(publicDoc.public.filter((s) => !s.skipForMember))];
  }
  if (role === 'member') {
    return [...clean(publicDoc.member), ...clean(publicDoc.public.filter((s) => !s.skipForMember))];
  }
  return clean(publicDoc.public);
}
