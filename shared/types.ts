export type GhHealth = {
  ghAvailable: boolean;
  authenticated: boolean;
  viewer?: {
    login: string;
    name?: string | null;
    avatarUrl?: string | null;
    htmlUrl?: string | null;
  };
  message?: string;
};

export type Language = "zh" | "en";
export type SyncMode = "fast" | "full";

export type Repository = {
  id: number;
  fullName: string;
  owner: string;
  name: string;
  groupName: string;
  description?: string | null;
  url?: string | null;
  isPrivate: boolean;
  isInterested: boolean;
  defaultBranch?: string | null;
  primaryLanguage?: string | null;
  primaryLanguageColor?: string | null;
  viewerPermission?: string | null;
  stargazerCount: number;
  forkCount: number;
  openPrCount: number;
  recentMergedPrCount: number;
  failingPrCount: number;
  stalePrCount: number;
  attentionScore: number;
  pushedAt?: string | null;
  syncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PullRequest = {
  id: string;
  repoFullName: string;
  number: number;
  title: string;
  author?: string | null;
  url: string;
  state: string;
  isDraft: boolean;
  mergeable?: string | null;
  reviewDecision?: string | null;
  statusSummary: string;
  statusState: "success" | "failure" | "pending" | "unknown";
  comments: number;
  additions: number;
  deletions: number;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string | null;
  closedAt?: string | null;
  headRef: string;
  baseRef: string;
  labels: string[];
  assignees: string[];
  reviewRequests: string[];
  latestReviews: string[];
  attentionScore: number;
  reasons: string[];
  syncedAt: string;
};

export type ReportItemKind = "action" | "change" | "highlight" | "risk" | "suggestion";

export type ReportItem = {
  kind: ReportItemKind;
  title: string;
  body: string;
  repoFullName?: string;
  prNumber?: number;
  url?: string;
  priority: number;
};

export type DailyReport = {
  id: number;
  language: Language;
  runDate: string;
  title: string;
  summary: string;
  items: ReportItem[];
  createdAt: string;
};

export type Subscription = {
  id: number;
  target: string;
  mode: "owner" | "repository";
  owner?: string | null;
  repoFullName?: string | null;
  groupName: string;
  enabled: boolean;
  repoCount: number;
  failureCount: number;
  lastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SyncResult = {
  repo: Repository;
  syncMode: SyncMode;
  prCount: number;
  openPrCount: number;
  recentMergedPrCount: number;
  syncedAt: string;
};

export type ScanTargetResult = {
  target: string;
  mode: "owner" | "repository";
  syncMode: SyncMode;
  subscription?: Subscription;
  repositories: Repository[];
  synced: SyncResult[];
  failures: Array<{
    repoFullName: string;
    error: string;
  }>;
  scannedAt: string;
};

export type ApiErrorPayload = {
  error: string;
  details?: string;
};
