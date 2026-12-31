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
};

export type GuideContextResponse = {
  ok: true;
  role: GuideRole;
  greeting: string;
  suggestions: string[];
  modeLabel: string;
};

export type GuideChatRequest = {
  message: string;
  path?: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
};
