export type MechanicSeverity = 'info' | 'warning' | 'critical';
export type MechanicFindingStatus = 'ok' | 'fixed' | 'unresolved';
export type MechanicRunStatus = 'healthy' | 'fixed' | 'attention' | 'failed';
export type MechanicTrigger = 'scheduled' | 'manual';

export type MechanicFinding = {
  id?: string;
  check_key: string;
  category: string;
  title: string;
  severity: MechanicSeverity;
  status: MechanicFindingStatus;
  summary: string;
  impact: string;
  action_taken: string;
  details?: Record<string, unknown> | null;
  created_at?: string;
};

export type MechanicRun = {
  id: string | null;
  trigger: MechanicTrigger;
  actor_email: string | null;
  status: MechanicRunStatus;
  headline: string;
  summary: string;
  ai_summary: string | null;
  checks_run: number;
  ok_count: number;
  fixed_count: number;
  unresolved_count: number;
  duration_ms: number;
  error: string | null;
  created_at: string;
  finished_at: string | null;
};

export type MechanicConfig = {
  schedule: string;
  scheduleLabel: string;
  freeAiConfigured: boolean;
  cronConfigured: boolean;
  paymentsMode: string;
};

export type MechanicGuideLog = {
  id: string;
  role: string;
  path: string;
  question: string;
  reply: string;
  emotion: string;
  model: string;
  latency_ms: number;
  cache_hit: boolean;
  blocked: boolean;
  fallback: boolean;
  created_at: string;
};

export type MechanicDashboardResponse = {
  ok: true;
  latest: { run: MechanicRun; findings: MechanicFinding[] } | null;
  runs: MechanicRun[];
  config: MechanicConfig;
  guideLogs: MechanicGuideLog[];
  persisted?: boolean;
};

export type MechanicRunResult = {
  persisted: boolean;
  run: MechanicRun;
  findings: MechanicFinding[];
};
