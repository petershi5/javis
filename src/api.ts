import type {
  DailyReport,
  GhHealth,
  Language,
  PullRequest,
  Repository,
  ScanTargetResult,
  Subscription,
  SyncMode,
  SyncResult
} from "../shared/types";

const jsonHeaders = {
  "Content-Type": "application/json"
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const payload = (await response.json()) as { error?: string; details?: string };
      detail = payload.details ?? payload.error ?? detail;
    } catch {
      // Keep the HTTP status text as the fallback.
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export const api = {
  health: () => request<GhHealth>("/api/health"),
  repositories: () => request<Repository[]>("/api/repositories"),
  updateRepositoryInterest: (id: number, isInterested: boolean) =>
    request<Repository>(`/api/repositories/${id}`, {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ isInterested })
    }),
  subscriptions: () => request<Subscription[]>("/api/subscriptions"),
  addRepository: (fullName: string, groupName: string) =>
    request<Repository>("/api/repositories", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ fullName, groupName })
    }),
  scanTarget: (target: string, groupName: string, syncMode: SyncMode = "full") =>
    request<ScanTargetResult>(`/api/sources/scan?mode=${syncMode}`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ target, groupName })
    }),
  subscribeTarget: (target: string, groupName: string) =>
    request<Subscription>("/api/subscriptions", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ target, groupName })
    }),
  syncSubscription: (id: number, syncMode: SyncMode = "fast") =>
    request<ScanTargetResult>(`/api/subscriptions/${id}/sync?mode=${syncMode}`, {
      method: "POST"
    }),
  syncRepository: (id: number, syncMode: SyncMode = "fast") =>
    request<SyncResult>(`/api/repositories/${id}/sync?mode=${syncMode}`, {
      method: "POST"
    }),
  syncAll: (syncMode: SyncMode = "fast") =>
    request<Array<SyncResult | ScanTargetResult>>(`/api/sync?mode=${syncMode}`, {
      method: "POST"
    }),
  pullRequests: () => request<PullRequest[]>("/api/pull-requests"),
  latestReport: (language: Language) => request<DailyReport | null>(`/api/reports/latest?lang=${language}`),
  generateReport: (language: Language) =>
    request<DailyReport>(`/api/reports/daily?lang=${language}`, {
      method: "POST"
    })
};
