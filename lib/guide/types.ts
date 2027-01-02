export const GUIDE_EMOTIONS = ['idle', 'wave', 'point', 'celebrate', 'thinking'] as const;

export type GuideEmotion = (typeof GUIDE_EMOTIONS)[number];
export type GuideRole = 'guest' | 'member' | 'admin';

export type GuideAction =
  | { type: 'NAVIGATE'; path: string }
  | { type: 'SCROLL_TO'; targetId: string }
  | { type: 'HIGHLIGHT'; targetId: string; durationMs: number };

export type GuideReply = {
  reply: string;
  emotion: GuideEmotion;
  actions: GuideAction[];
};

export type GuideChatResponse = GuideReply & {
  ok: true;
  role: GuideRole;
  suggestions: string[];
  /** Ask the browser widget to start the role-appropriate guided tour. */
  startTour?: boolean;
};

/** One hand-holding step of the guided site tour (D-047), supplied server-side per verified role. */
export type GuideTourStep = {
  path: string;
  /** Element id to scroll to and highlight; omitted means the page itself is highlighted. */
  targetId?: string;
  /** Admin tab to switch to before highlighting an admin target (admin role only). */
  tab?: string;
  title: string;
  text: string;
  emotion?: GuideEmotion;
  durationMs?: number;
  scrollBlock?: 'start' | 'center';
};

export type GuideContextResponse = {
  ok: true;
  role: GuideRole;
  greeting: string;
  suggestions: string[];
  modeLabel: string;
  /** Friendly labels for the highlight annotation for this role's allowed targets. */
  targetLabels: Record<string, string>;
  /** Role-scoped guided tour, resolved on the server; never contains other roles' features. */
  tour: GuideTourStep[];
};

export const GUIDE_HISTORY_TTL_DAYS = 7;

export type GuideChatRequest = {
  message: string;
  path?: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  /** D-059: screenshot captured from the screen the user explicitly chose to share (data URL, never stored). */
  screenImage?: string;
  /** D-059: visible page text snapshot sent with or without a screenshot. */
  screenText?: string;
};
