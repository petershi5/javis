import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { GhHealth, PullRequest, Repository, ScanTargetResult, Subscription, SyncMode, SyncResult } from "../shared/types.js";
import {
  getRepositoryByFullName,
  getRepositories,
  getSubscriptionById,
  getSubscriptions,
  replacePullRequests,
  updateSubscriptionSyncStats,
  upsertRepository,
  upsertSubscription
} from "./db.js";

const execFileAsync = promisify(execFile);

type GhRepoPayload = {
  nameWithOwner: string;
  name: string;
  owner?: { login?: string };
  description?: string | null;
  url?: string | null;
  isPrivate?: boolean;
  defaultBranchRef?: { name?: string } | null;
  primaryLanguage?: { name?: string; color?: string | null } | null;
  viewerPermission?: string | null;
  stargazerCount?: number;
  forkCount?: number;
  pushedAt?: string | null;
};

type GhPrPayload = {
  number: number;
  title: string;
  author?: { login?: string } | null;
  url: string;
  state: string;
  isDraft?: boolean;
  mergeable?: string | null;
  reviewDecision?: string | null;
  statusCheckRollup?: unknown;
  comments?: unknown[];
  additions?: number;
  deletions?: number;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string | null;
  closedAt?: string | null;
  headRefName?: string;
  baseRefName?: string;
  labels?: Array<{ name?: string }>;
  assignees?: Array<{ login?: string }>;
  reviewRequests?: Array<{ login?: string; name?: string; slug?: string }>;
  latestReviews?: Array<{ author?: { login?: string }; state?: string }>;
};

type CheckSummary = {
  state: PullRequest["statusState"];
  summary: string;
};

type ParsedTarget =
  | {
      kind: "owner";
      owner: string;
    }
  | {
      kind: "repo";
      fullName: string;
    };

const repoFields = [
  "nameWithOwner",
  "name",
  "owner",
  "description",
  "url",
  "isPrivate",
  "defaultBranchRef",
  "primaryLanguage",
  "viewerPermission",
  "stargazerCount",
  "forkCount",
  "pushedAt"
].join(",");

const prFields = [
  "number",
  "title",
  "author",
  "url",
  "state",
  "isDraft",
  "mergeable",
  "reviewDecision",
  "statusCheckRollup",
  "comments",
  "additions",
  "deletions",
  "createdAt",
  "updatedAt",
  "mergedAt",
  "closedAt",
  "headRefName",
  "baseRefName",
  "labels",
  "assignees",
  "reviewRequests",
  "latestReviews"
].join(",");

const prActivityFields = [
  "number",
  "title",
  "author",
  "url",
  "state",
  "additions",
  "deletions",
  "createdAt",
  "updatedAt",
  "mergedAt",
  "closedAt",
  "headRefName",
  "baseRefName",
  "labels"
].join(",");

const recentActivityDays = Number(process.env.JAVIS_ACTIVITY_DAYS ?? "2");
const syncConcurrency = Math.max(1, Number(process.env.JAVIS_SYNC_CONCURRENCY ?? "3"));

type ExecFailure = Error & {
  stdout?: string;
  stderr?: string;
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientGhError(error: unknown): boolean {
  const failure = error as ExecFailure;
  const output = `${failure.message ?? ""}\n${failure.stdout ?? ""}\n${failure.stderr ?? ""}`;
  return /HTTP (502|503|504)|Bad Gateway|Service Unavailable|Gateway Timeout/i.test(output);
}

async function runGh(args: string[], attempt = 0): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      maxBuffer: 1024 * 1024 * 20,
      env: {
        ...process.env,
        GH_PROMPT_DISABLED: "1"
      }
    });
    return stdout;
  } catch (error) {
    if (attempt < 2 && isTransientGhError(error)) {
      await delay(750 * (attempt + 1));
      return runGh(args, attempt + 1);
    }
    throw error;
  }
}

async function runGhJson<T>(args: string[]): Promise<T> {
  const stdout = await runGh(args);
  return JSON.parse(stdout) as T;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await mapper(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function parseGithubTarget(input: string): ParsedTarget {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("target is required");
  }

  let normalized = trimmed
    .replace(/^git@github\.com:/i, "")
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^github\.com[:/]/i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");

  try {
    const url = new URL(trimmed);
    if (url.hostname.toLowerCase() === "github.com") {
      normalized = url.pathname.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/i, "");
    }
  } catch {
    // Non-URL inputs are handled by the normalized string above.
  }

  const [owner, repo] = normalized.split("/").filter(Boolean);
  if (!owner) {
    throw new Error("target is required");
  }

  if (repo) {
    return {
      kind: "repo",
      fullName: `${owner}/${repo}`
    };
  }

  return {
    kind: "owner",
    owner
  };
}

function canonicalTarget(target: ParsedTarget): string {
  return target.kind === "owner" ? target.owner : target.fullName;
}

function subscriptionInput(target: ParsedTarget, groupName: string) {
  return {
    target: canonicalTarget(target),
    mode: target.kind === "owner" ? ("owner" as const) : ("repository" as const),
    owner: target.kind === "owner" ? target.owner : target.fullName.split("/")[0],
    repoFullName: target.kind === "repo" ? target.fullName : null,
    groupName: groupName.trim() || "Inbox"
  };
}

function upsertRepositoryPayload(
  payload: GhRepoPayload,
  groupName: string,
  options: { defaultInterested?: boolean } = {}
): Repository {
  const [ownerFromName, repoNameFromName] = payload.nameWithOwner.split("/");

  return upsertRepository({
    fullName: payload.nameWithOwner,
    owner: payload.owner?.login ?? ownerFromName,
    name: payload.name ?? repoNameFromName,
    groupName: groupName.trim() || getRepositoryByFullName(payload.nameWithOwner)?.groupName || "Inbox",
    description: payload.description ?? null,
    url: payload.url ?? null,
    isPrivate: Boolean(payload.isPrivate),
    isInterested: options.defaultInterested ?? true,
    defaultBranch: payload.defaultBranchRef?.name || null,
    primaryLanguage: payload.primaryLanguage?.name ?? null,
    primaryLanguageColor: payload.primaryLanguage?.color ?? null,
    viewerPermission: payload.viewerPermission ?? null,
    stargazerCount: payload.stargazerCount ?? 0,
    forkCount: payload.forkCount ?? 0,
    pushedAt: payload.pushedAt ?? null,
    syncedAt: new Date().toISOString()
  });
}

export async function getGhHealth(): Promise<GhHealth> {
  try {
    await runGh(["--version"]);
  } catch (error) {
    return {
      ghAvailable: false,
      authenticated: false,
      message: error instanceof Error ? error.message : "gh is not available"
    };
  }

  try {
    await runGh(["auth", "status"]);
    const viewer = await runGhJson<{
      login: string;
      name?: string | null;
      avatar_url?: string | null;
      html_url?: string | null;
    }>(["api", "user"]);

    return {
      ghAvailable: true,
      authenticated: true,
      viewer: {
        login: viewer.login,
        name: viewer.name,
        avatarUrl: viewer.avatar_url,
        htmlUrl: viewer.html_url
      }
    };
  } catch (error) {
    return {
      ghAvailable: true,
      authenticated: false,
      message: error instanceof Error ? error.message : "gh is not authenticated"
    };
  }
}

export async function fetchRepository(fullNameInput: string, groupName = "Inbox"): Promise<Repository> {
  const target = parseGithubTarget(fullNameInput);
  if (target.kind !== "repo") {
    throw new Error("repository target must include owner/repo");
  }

  const fullName = target.fullName;
  const payload = await runGhJson<GhRepoPayload>(["repo", "view", fullName, "--json", repoFields]);

  return upsertRepositoryPayload(payload, groupName, { defaultInterested: true });
}

export async function fetchRepositoriesForOwner(
  ownerInput: string,
  groupName = "Inbox",
  options: { defaultInterested?: boolean } = {}
): Promise<Repository[]> {
  const target = parseGithubTarget(ownerInput);
  const owner = target.kind === "owner" ? target.owner : target.fullName.split("/")[0];
  const payloads = await runGhJson<GhRepoPayload[]>([
    "repo",
    "list",
    owner,
    "--limit",
    "1000",
    "--json",
    repoFields
  ]);

  return payloads.map((payload) => upsertRepositoryPayload(payload, groupName, options));
}

export async function syncRepository(
  fullName: string,
  syncMode: SyncMode = "full",
  options: { refreshRepository?: boolean } = {}
): Promise<SyncResult> {
  const existingGroup = getRepositoryByFullName(fullName)?.groupName ?? "Inbox";
  const repo =
    options.refreshRepository === false
      ? getRepositoryByFullName(fullName) ?? (await fetchRepository(fullName, existingGroup))
      : await fetchRepository(fullName, existingGroup);
  const rawOpenPrs = await runGhJson<GhPrPayload[]>([
    "pr",
    "list",
    "--repo",
    repo.fullName,
    "--state",
    "open",
    "--limit",
    "80",
    "--json",
    prFields
  ]);

  const [rawMergedPrs, rawClosedPrs] =
    syncMode === "full"
      ? await Promise.all([
          runGhJson<GhPrPayload[]>([
            "pr",
            "list",
            "--repo",
            repo.fullName,
            "--state",
            "merged",
            "--limit",
            "80",
            "--json",
            prActivityFields
          ]),
          runGhJson<GhPrPayload[]>([
            "pr",
            "list",
            "--repo",
            repo.fullName,
            "--state",
            "closed",
            "--limit",
            "40",
            "--json",
            prActivityFields
          ])
        ])
      : [[], []];

  const recentMergedPrs =
    syncMode === "full" ? rawMergedPrs.filter((payload) => isRecentPullRequest(payload, "merged")) : [];
  const recentClosedPrs =
    syncMode === "full" ? rawClosedPrs.filter((payload) => isRecentPullRequest(payload, "closed")) : [];
  const combined = new Map<number, GhPrPayload>();

  for (const payload of [...rawOpenPrs, ...recentMergedPrs, ...recentClosedPrs]) {
    combined.set(payload.number, payload);
  }

  const syncedAt = new Date().toISOString();
  const prs = [...combined.values()].map((payload) => mapPullRequest(repo.fullName, payload, syncedAt));
  replacePullRequests(repo.fullName, prs, { scope: syncMode === "fast" ? "open" : "all" });

  const updatedRepo = getRepositoryByFullName(repo.fullName)!;
  return {
    repo: updatedRepo,
    syncMode,
    prCount: prs.length,
    openPrCount: updatedRepo.openPrCount,
    recentMergedPrCount: updatedRepo.recentMergedPrCount,
    syncedAt
  };
}

export async function subscribeTarget(targetInput: string, groupName = "Inbox"): Promise<Subscription> {
  const target = parseGithubTarget(targetInput);
  return upsertSubscription(subscriptionInput(target, groupName));
}

export async function syncSubscriptionById(id: number, syncMode: SyncMode = "fast"): Promise<ScanTargetResult> {
  const subscription = getSubscriptionById(id);
  if (!subscription) {
    throw new Error("subscription not found");
  }

  return scanTarget(subscription.repoFullName ?? subscription.owner ?? subscription.target, subscription.groupName, syncMode);
}

export async function syncAllSubscriptions(syncMode: SyncMode = "fast"): Promise<ScanTargetResult[]> {
  const subscriptions = getSubscriptions().filter((subscription) => subscription.enabled);
  const results: ScanTargetResult[] = [];

  for (const subscription of subscriptions) {
    results.push(await syncSubscriptionById(subscription.id, syncMode));
  }

  return results;
}

export async function syncTrackedRepositories(syncMode: SyncMode = "fast"): Promise<SyncResult[]> {
  const repos = getRepositories().filter((repo) => repo.isInterested);
  const results: SyncResult[] = [];

  const settled = await mapWithConcurrency(repos, syncConcurrency, (repo) =>
    syncRepository(repo.fullName, syncMode, { refreshRepository: false })
  );
  results.push(...settled);

  return results;
}

export async function scanTarget(
  targetInput: string,
  groupName = "Inbox",
  syncMode: SyncMode = "full"
): Promise<ScanTargetResult> {
  const target = parseGithubTarget(targetInput);
  const scannedAt = new Date().toISOString();
  const subscription = upsertSubscription(subscriptionInput(target, groupName));
  const repositories =
    target.kind === "owner"
      ? await fetchRepositoriesForOwner(target.owner, groupName, { defaultInterested: false })
      : [await fetchRepository(target.fullName, groupName)];
  const repositoriesToSync = repositories.filter((repo) => repo.isInterested);
  const synced: SyncResult[] = [];
  const failures: ScanTargetResult["failures"] = [];

  await mapWithConcurrency(repositoriesToSync, syncConcurrency, async (repo) => {
    try {
      synced.push(await syncRepository(repo.fullName, syncMode, { refreshRepository: false }));
    } catch (error) {
      failures.push({
        repoFullName: repo.fullName,
        error: error instanceof Error ? error.message : "Unknown sync error"
      });
    }
  });

  const syncedByName = new Map(synced.map((result) => [result.repo.fullName, result.repo]));
  const updatedSubscription = updateSubscriptionSyncStats(subscription.id, {
    repoCount: repositories.length,
    failureCount: failures.length,
    lastSyncedAt: scannedAt
  });

  return {
    target: canonicalTarget(target),
    mode: target.kind === "owner" ? "owner" : "repository",
    syncMode,
    subscription: updatedSubscription,
    repositories: repositories.map((repo) => syncedByName.get(repo.fullName) ?? repo),
    synced,
    failures,
    scannedAt
  };
}

function listFromPeople(people?: Array<{ login?: string; name?: string; slug?: string }>): string[] {
  if (!people) {
    return [];
  }
  return people.map((person) => person.login ?? person.name ?? person.slug).filter(Boolean) as string[];
}

function summarizeChecks(statusCheckRollup: unknown): CheckSummary {
  const rawItems = Array.isArray(statusCheckRollup)
    ? statusCheckRollup
    : typeof statusCheckRollup === "object" && statusCheckRollup !== null && "nodes" in statusCheckRollup
      ? (statusCheckRollup as { nodes?: unknown[] }).nodes ?? []
      : [];

  if (rawItems.length === 0) {
    return { state: "unknown", summary: "No checks" };
  }

  let success = 0;
  let failure = 0;
  let pending = 0;

  for (const item of rawItems) {
    if (typeof item !== "object" || item === null) {
      pending += 1;
      continue;
    }

    const record = item as Record<string, unknown>;
    const token = String(
      record.conclusion ?? record.state ?? record.status ?? record.workflowState ?? ""
    ).toLowerCase();

    if (["success", "successful", "completed", "neutral", "skipped"].includes(token)) {
      success += 1;
    } else if (
      ["failure", "failed", "error", "cancelled", "canceled", "timed_out", "action_required"].includes(
        token
      )
    ) {
      failure += 1;
    } else {
      pending += 1;
    }
  }

  if (failure > 0) {
    return { state: "failure", summary: `${failure} failed / ${rawItems.length} checks` };
  }

  if (pending > 0) {
    return { state: "pending", summary: `${pending} pending / ${rawItems.length} checks` };
  }

  return { state: "success", summary: `${success} passing checks` };
}

function daysSince(isoDate: string): number {
  const updated = new Date(isoDate).getTime();
  if (Number.isNaN(updated)) {
    return 0;
  }
  return Math.floor((Date.now() - updated) / 86_400_000);
}

function isRecentIsoDate(isoDate?: string | null, days = recentActivityDays): boolean {
  if (!isoDate) {
    return false;
  }
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return Date.now() - timestamp <= days * 86_400_000;
}

function isRecentPullRequest(payload: GhPrPayload, kind: "merged" | "closed"): boolean {
  if (kind === "merged") {
    return isRecentIsoDate(payload.mergedAt ?? payload.closedAt ?? payload.updatedAt);
  }
  return !payload.mergedAt && isRecentIsoDate(payload.closedAt ?? payload.updatedAt);
}

function attentionForPr(payload: GhPrPayload, checks: CheckSummary): { score: number; reasons: string[] } {
  const derivedState = derivePrState(payload);
  let score = derivedState === "OPEN" ? 10 : 5;
  const reasons: string[] = [];
  const staleDays = daysSince(payload.updatedAt);

  if (derivedState === "MERGED") {
    const mergedDays = daysSince(payload.mergedAt ?? payload.updatedAt);
    score += Math.max(0, 22 - mergedDays * 2);
    reasons.push("最近合并");
    return { score: Math.min(100, score), reasons };
  }

  if (derivedState === "CLOSED") {
    reasons.push("最近关闭");
    return { score: Math.min(100, score), reasons };
  }

  if (checks.state === "failure") {
    score += 35;
    reasons.push("CI 失败");
  } else if (checks.state === "pending") {
    score += 8;
    reasons.push("CI 等待中");
  }

  if (payload.reviewDecision === "REVIEW_REQUIRED") {
    score += 30;
    reasons.push("需要评审");
  }

  if (payload.reviewDecision === "CHANGES_REQUESTED") {
    score += 25;
    reasons.push("有修改请求");
  }

  if (payload.mergeable === "CONFLICTING") {
    score += 25;
    reasons.push("存在冲突");
  }

  if (staleDays >= 7) {
    score += Math.min(25, 10 + staleDays);
    reasons.push("停滞超过 7 天");
  }

  const commentCount = payload.comments?.length ?? 0;
  if (commentCount >= 8) {
    score += 8;
    reasons.push("讨论活跃");
  }

  const requested = listFromPeople(payload.reviewRequests);
  if (requested.length > 0) {
    score += 8;
    reasons.push("等待评审人");
  }

  if (payload.isDraft) {
    score = Math.max(0, score - 15);
    reasons.push("草稿");
  }

  if (reasons.length === 0) {
    reasons.push("普通开放 PR");
  }

  return { score: Math.min(100, score), reasons };
}

function listLabels(labels?: Array<{ name?: string }>): string[] {
  if (!labels) {
    return [];
  }
  return labels.map((label) => label.name).filter(Boolean) as string[];
}

function derivePrState(payload: GhPrPayload): PullRequest["state"] {
  if (payload.mergedAt) {
    return "MERGED";
  }
  if (payload.closedAt && payload.state !== "OPEN") {
    return "CLOSED";
  }
  return payload.state || "OPEN";
}

function mapPullRequest(repoFullName: string, payload: GhPrPayload, syncedAt: string): PullRequest {
  const checks = summarizeChecks(payload.statusCheckRollup);
  const attention = attentionForPr(payload, checks);
  const state = derivePrState(payload);

  return {
    id: `${repoFullName}#${payload.number}`,
    repoFullName,
    number: payload.number,
    title: payload.title,
    author: payload.author?.login ?? null,
    url: payload.url,
    state,
    isDraft: Boolean(payload.isDraft),
    mergeable: payload.mergeable ?? null,
    reviewDecision: payload.reviewDecision ?? null,
    statusSummary: checks.summary,
    statusState: checks.state,
    comments: payload.comments?.length ?? 0,
    additions: payload.additions ?? 0,
    deletions: payload.deletions ?? 0,
    createdAt: payload.createdAt,
    updatedAt: payload.updatedAt,
    mergedAt: payload.mergedAt ?? null,
    closedAt: payload.closedAt ?? null,
    headRef: payload.headRefName ?? "",
    baseRef: payload.baseRefName ?? "",
    labels: listLabels(payload.labels),
    assignees: listFromPeople(payload.assignees),
    reviewRequests: listFromPeople(payload.reviewRequests),
    latestReviews:
      payload.latestReviews
        ?.map((review) => `${review.author?.login ?? "unknown"}:${review.state ?? "COMMENTED"}`)
        .filter(Boolean) ?? [],
    attentionScore: attention.score,
    reasons: attention.reasons,
    syncedAt
  };
}
