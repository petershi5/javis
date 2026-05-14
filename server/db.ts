import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DailyReport, Language, PullRequest, ReportItem, Repository, Subscription } from "../shared/types.js";

type RepositoryDraft = Omit<
  Repository,
  | "id"
  | "openPrCount"
  | "recentMergedPrCount"
  | "failingPrCount"
  | "stalePrCount"
  | "attentionScore"
  | "createdAt"
  | "updatedAt"
>;

type PullRequestDraft = PullRequest;

type RepoRow = {
  id: number;
  full_name: string;
  owner: string;
  name: string;
  group_name: string;
  description: string | null;
  url: string | null;
  is_private: number;
  is_interested: number;
  default_branch: string | null;
  primary_language: string | null;
  primary_language_color: string | null;
  viewer_permission: string | null;
  stargazer_count: number;
  fork_count: number;
  open_pr_count: number;
  recent_merged_pr_count: number;
  failing_pr_count: number;
  stale_pr_count: number;
  attention_score: number;
  pushed_at: string | null;
  synced_at: string | null;
  created_at: string;
  updated_at: string;
};

type PullRequestRow = {
  id: string;
  repo_full_name: string;
  number: number;
  title: string;
  author: string | null;
  url: string;
  state: string;
  is_draft: number;
  mergeable: string | null;
  review_decision: string | null;
  status_summary: string;
  status_state: PullRequest["statusState"];
  comments: number;
  additions: number;
  deletions: number;
  created_at: string;
  updated_at: string;
  merged_at: string | null;
  closed_at: string | null;
  head_ref: string;
  base_ref: string;
  labels_json: string;
  assignees_json: string;
  review_requests_json: string;
  latest_reviews_json: string;
  attention_score: number;
  reasons_json: string;
  synced_at: string;
};

type ReportRow = {
  id: number;
  language: Language;
  run_date: string;
  title: string;
  summary: string;
  items_json: string;
  created_at: string;
};

type SubscriptionRow = {
  id: number;
  target: string;
  mode: "owner" | "repository";
  owner: string | null;
  repo_full_name: string | null;
  group_name: string;
  enabled: number;
  repo_count: number;
  failure_count: number;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
};

const dataDir = process.env.JAVIS_DATA_DIR ?? join(process.cwd(), ".javis");
const dbPath = join(dataDir, "javis.db");

if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS repositories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL UNIQUE,
    owner TEXT NOT NULL,
    name TEXT NOT NULL,
    group_name TEXT NOT NULL DEFAULT 'Inbox',
    description TEXT,
    url TEXT,
    is_private INTEGER NOT NULL DEFAULT 0,
    is_interested INTEGER NOT NULL DEFAULT 1,
    default_branch TEXT,
    primary_language TEXT,
    primary_language_color TEXT,
    viewer_permission TEXT,
    stargazer_count INTEGER NOT NULL DEFAULT 0,
    fork_count INTEGER NOT NULL DEFAULT 0,
    open_pr_count INTEGER NOT NULL DEFAULT 0,
    recent_merged_pr_count INTEGER NOT NULL DEFAULT 0,
    failing_pr_count INTEGER NOT NULL DEFAULT 0,
    stale_pr_count INTEGER NOT NULL DEFAULT 0,
    attention_score INTEGER NOT NULL DEFAULT 0,
    pushed_at TEXT,
    synced_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pull_requests (
    id TEXT PRIMARY KEY,
    repo_full_name TEXT NOT NULL,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    author TEXT,
    url TEXT NOT NULL,
    state TEXT NOT NULL,
    is_draft INTEGER NOT NULL DEFAULT 0,
    mergeable TEXT,
    review_decision TEXT,
    status_summary TEXT NOT NULL,
    status_state TEXT NOT NULL,
    comments INTEGER NOT NULL DEFAULT 0,
    additions INTEGER NOT NULL DEFAULT 0,
    deletions INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    merged_at TEXT,
    closed_at TEXT,
    head_ref TEXT NOT NULL,
    base_ref TEXT NOT NULL,
    labels_json TEXT NOT NULL DEFAULT '[]',
    assignees_json TEXT NOT NULL DEFAULT '[]',
    review_requests_json TEXT NOT NULL DEFAULT '[]',
    latest_reviews_json TEXT NOT NULL DEFAULT '[]',
    attention_score INTEGER NOT NULL DEFAULT 0,
    reasons_json TEXT NOT NULL DEFAULT '[]',
    synced_at TEXT NOT NULL,
    UNIQUE(repo_full_name, number),
    FOREIGN KEY(repo_full_name) REFERENCES repositories(full_name) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    language TEXT NOT NULL DEFAULT 'zh',
    run_date TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    items_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target TEXT NOT NULL UNIQUE,
    mode TEXT NOT NULL,
    owner TEXT,
    repo_full_name TEXT,
    group_name TEXT NOT NULL DEFAULT 'Inbox',
    enabled INTEGER NOT NULL DEFAULT 1,
    repo_count INTEGER NOT NULL DEFAULT 0,
    failure_count INTEGER NOT NULL DEFAULT 0,
    last_synced_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

function hasColumn(table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === column);
}

function ensureColumn(table: string, column: string, definition: string): void {
  if (!hasColumn(table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn("repositories", "recent_merged_pr_count", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("repositories", "is_interested", "INTEGER NOT NULL DEFAULT 1");
ensureColumn("pull_requests", "merged_at", "TEXT");
ensureColumn("pull_requests", "closed_at", "TEXT");
ensureColumn("pull_requests", "labels_json", "TEXT NOT NULL DEFAULT '[]'");
ensureColumn("reports", "language", "TEXT NOT NULL DEFAULT 'zh'");

function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function repoFromRow(row: RepoRow): Repository {
  return {
    id: row.id,
    fullName: row.full_name,
    owner: row.owner,
    name: row.name,
    groupName: row.group_name,
    description: row.description,
    url: row.url,
    isPrivate: Boolean(row.is_private),
    isInterested: Boolean(row.is_interested),
    defaultBranch: row.default_branch,
    primaryLanguage: row.primary_language,
    primaryLanguageColor: row.primary_language_color,
    viewerPermission: row.viewer_permission,
    stargazerCount: row.stargazer_count,
    forkCount: row.fork_count,
    openPrCount: row.open_pr_count,
    recentMergedPrCount: row.recent_merged_pr_count,
    failingPrCount: row.failing_pr_count,
    stalePrCount: row.stale_pr_count,
    attentionScore: row.attention_score,
    pushedAt: row.pushed_at,
    syncedAt: row.synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function prFromRow(row: PullRequestRow): PullRequest {
  return {
    id: row.id,
    repoFullName: row.repo_full_name,
    number: row.number,
    title: row.title,
    author: row.author,
    url: row.url,
    state: row.state,
    isDraft: Boolean(row.is_draft),
    mergeable: row.mergeable,
    reviewDecision: row.review_decision,
    statusSummary: row.status_summary,
    statusState: row.status_state,
    comments: row.comments,
    additions: row.additions,
    deletions: row.deletions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mergedAt: row.merged_at,
    closedAt: row.closed_at,
    headRef: row.head_ref,
    baseRef: row.base_ref,
    labels: parseJsonArray(row.labels_json),
    assignees: parseJsonArray(row.assignees_json),
    reviewRequests: parseJsonArray(row.review_requests_json),
    latestReviews: parseJsonArray(row.latest_reviews_json),
    attentionScore: row.attention_score,
    reasons: parseJsonArray(row.reasons_json),
    syncedAt: row.synced_at
  };
}

function subscriptionFromRow(row: SubscriptionRow): Subscription {
  return {
    id: row.id,
    target: row.target,
    mode: row.mode,
    owner: row.owner,
    repoFullName: row.repo_full_name,
    groupName: row.group_name,
    enabled: Boolean(row.enabled),
    repoCount: row.repo_count,
    failureCount: row.failure_count,
    lastSyncedAt: row.last_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function reportFromRow(row: ReportRow): DailyReport {
  let items: ReportItem[] = [];
  try {
    const parsed = JSON.parse(row.items_json);
    items = Array.isArray(parsed) ? parsed : [];
  } catch {
    items = [];
  }

  return {
    id: row.id,
    language: row.language,
    runDate: row.run_date,
    title: row.title,
    summary: row.summary,
    items,
    createdAt: row.created_at
  };
}

export function upsertRepository(repo: RepositoryDraft): Repository {
  db.prepare(`
    INSERT INTO repositories (
      full_name,
      owner,
      name,
      group_name,
      description,
      url,
      is_private,
      is_interested,
      default_branch,
      primary_language,
      primary_language_color,
      viewer_permission,
      stargazer_count,
      fork_count,
      pushed_at,
      synced_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(full_name) DO UPDATE SET
      owner = excluded.owner,
      name = excluded.name,
      group_name = COALESCE(NULLIF(excluded.group_name, ''), repositories.group_name),
      description = excluded.description,
      url = excluded.url,
      is_private = excluded.is_private,
      is_interested = repositories.is_interested,
      default_branch = excluded.default_branch,
      primary_language = excluded.primary_language,
      primary_language_color = excluded.primary_language_color,
      viewer_permission = excluded.viewer_permission,
      stargazer_count = excluded.stargazer_count,
      fork_count = excluded.fork_count,
      pushed_at = excluded.pushed_at,
      synced_at = excluded.synced_at,
      updated_at = CURRENT_TIMESTAMP
  `).run(
    repo.fullName,
    repo.owner,
    repo.name,
    repo.groupName,
    repo.description ?? null,
    repo.url ?? null,
    repo.isPrivate ? 1 : 0,
    repo.isInterested ? 1 : 0,
    repo.defaultBranch ?? null,
    repo.primaryLanguage ?? null,
    repo.primaryLanguageColor ?? null,
    repo.viewerPermission ?? null,
    repo.stargazerCount,
    repo.forkCount,
    repo.pushedAt ?? null,
    repo.syncedAt ?? null
  );

  return getRepositoryByFullName(repo.fullName)!;
}

export function getRepositories(): Repository[] {
  const rows = db
    .prepare("SELECT * FROM repositories ORDER BY attention_score DESC, full_name ASC")
    .all() as RepoRow[];
  return rows.map(repoFromRow);
}

export function getRepositoryById(id: number): Repository | undefined {
  const row = db.prepare("SELECT * FROM repositories WHERE id = ?").get(id) as RepoRow | undefined;
  return row ? repoFromRow(row) : undefined;
}

export function getRepositoryByFullName(fullName: string): Repository | undefined {
  const row = db.prepare("SELECT * FROM repositories WHERE full_name = ?").get(fullName) as
    | RepoRow
    | undefined;
  return row ? repoFromRow(row) : undefined;
}

export function updateRepositoryInterest(id: number, isInterested: boolean): Repository | undefined {
  const repo = getRepositoryById(id);
  if (!repo) {
    return undefined;
  }

  db.exec("BEGIN");
  try {
    db.prepare(`
      UPDATE repositories
      SET
        is_interested = ?,
        open_pr_count = CASE WHEN ? = 0 THEN 0 ELSE open_pr_count END,
        recent_merged_pr_count = CASE WHEN ? = 0 THEN 0 ELSE recent_merged_pr_count END,
        failing_pr_count = CASE WHEN ? = 0 THEN 0 ELSE failing_pr_count END,
        stale_pr_count = CASE WHEN ? = 0 THEN 0 ELSE stale_pr_count END,
        attention_score = CASE WHEN ? = 0 THEN 0 ELSE attention_score END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      isInterested ? 1 : 0,
      isInterested ? 1 : 0,
      isInterested ? 1 : 0,
      isInterested ? 1 : 0,
      isInterested ? 1 : 0,
      isInterested ? 1 : 0,
      id
    );

    if (!isInterested) {
      db.prepare("DELETE FROM pull_requests WHERE repo_full_name = ?").run(repo.fullName);
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return getRepositoryById(id);
}

export function upsertSubscription(input: {
  target: string;
  mode: Subscription["mode"];
  owner?: string | null;
  repoFullName?: string | null;
  groupName: string;
}): Subscription {
  db.prepare(`
    INSERT INTO subscriptions (
      target,
      mode,
      owner,
      repo_full_name,
      group_name,
      enabled,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
    ON CONFLICT(target) DO UPDATE SET
      mode = excluded.mode,
      owner = excluded.owner,
      repo_full_name = excluded.repo_full_name,
      group_name = excluded.group_name,
      enabled = 1,
      updated_at = CURRENT_TIMESTAMP
  `).run(
    input.target,
    input.mode,
    input.owner ?? null,
    input.repoFullName ?? null,
    input.groupName || "Inbox"
  );

  return getSubscriptionByTarget(input.target)!;
}

export function updateSubscriptionSyncStats(
  id: number,
  stats: {
    repoCount: number;
    failureCount: number;
    lastSyncedAt: string;
  }
): Subscription {
  db.prepare(`
    UPDATE subscriptions
    SET
      repo_count = ?,
      failure_count = ?,
      last_synced_at = ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(stats.repoCount, stats.failureCount, stats.lastSyncedAt, id);

  return getSubscriptionById(id)!;
}

export function getSubscriptions(): Subscription[] {
  const rows = db
    .prepare("SELECT * FROM subscriptions ORDER BY enabled DESC, updated_at DESC, target ASC")
    .all() as SubscriptionRow[];
  return rows.map(subscriptionFromRow);
}

export function getSubscriptionById(id: number): Subscription | undefined {
  const row = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(id) as
    | SubscriptionRow
    | undefined;
  return row ? subscriptionFromRow(row) : undefined;
}

export function getSubscriptionByTarget(target: string): Subscription | undefined {
  const row = db.prepare("SELECT * FROM subscriptions WHERE target = ?").get(target) as
    | SubscriptionRow
    | undefined;
  return row ? subscriptionFromRow(row) : undefined;
}

export function replacePullRequests(
  repoFullName: string,
  prs: PullRequestDraft[],
  options: { scope?: "all" | "open" } = {}
): void {
  const syncedAt = new Date().toISOString();
  const scope = options.scope ?? "all";
  const insert = db.prepare(`
    INSERT INTO pull_requests (
      id,
      repo_full_name,
      number,
      title,
      author,
      url,
      state,
      is_draft,
      mergeable,
      review_decision,
      status_summary,
      status_state,
      comments,
      additions,
      deletions,
      created_at,
      updated_at,
      merged_at,
      closed_at,
      head_ref,
      base_ref,
      labels_json,
      assignees_json,
      review_requests_json,
      latest_reviews_json,
      attention_score,
      reasons_json,
      synced_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    if (scope === "open") {
      db.prepare("DELETE FROM pull_requests WHERE repo_full_name = ? AND state = 'OPEN'").run(repoFullName);
    } else {
      db.prepare("DELETE FROM pull_requests WHERE repo_full_name = ?").run(repoFullName);
    }

    for (const pr of prs) {
      insert.run(
        pr.id,
        pr.repoFullName,
        pr.number,
        pr.title,
        pr.author ?? null,
        pr.url,
        pr.state,
        pr.isDraft ? 1 : 0,
        pr.mergeable ?? null,
        pr.reviewDecision ?? null,
        pr.statusSummary,
        pr.statusState,
        pr.comments,
        pr.additions,
        pr.deletions,
        pr.createdAt,
        pr.updatedAt,
        pr.mergedAt ?? null,
        pr.closedAt ?? null,
        pr.headRef,
        pr.baseRef,
        JSON.stringify(pr.labels),
        JSON.stringify(pr.assignees),
        JSON.stringify(pr.reviewRequests),
        JSON.stringify(pr.latestReviews),
        pr.attentionScore,
        JSON.stringify(pr.reasons),
        syncedAt
      );
    }

    const stats = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN state = 'OPEN' THEN 1 ELSE 0 END), 0) AS open_pr_count,
        COALESCE(SUM(CASE WHEN state = 'MERGED' THEN 1 ELSE 0 END), 0) AS recent_merged_pr_count,
        COALESCE(SUM(CASE WHEN state = 'OPEN' AND status_state = 'failure' THEN 1 ELSE 0 END), 0) AS failing_pr_count,
        COALESCE(SUM(CASE WHEN state = 'OPEN' AND reasons_json LIKE '%停滞超过 7 天%' THEN 1 ELSE 0 END), 0) AS stale_pr_count,
        COALESCE(MAX(CASE WHEN state = 'OPEN' THEN attention_score ELSE 0 END), 0) AS top_score
      FROM pull_requests
      WHERE repo_full_name = ?
    `).get(repoFullName) as {
      open_pr_count: number;
      recent_merged_pr_count: number;
      failing_pr_count: number;
      stale_pr_count: number;
      top_score: number;
    };

    const attentionScore = Math.min(
      100,
      stats.top_score + Math.min(20, stats.open_pr_count * 2) + Math.min(12, stats.recent_merged_pr_count * 2)
    );

    db.prepare(`
      UPDATE repositories
      SET
        open_pr_count = ?,
        recent_merged_pr_count = ?,
        failing_pr_count = ?,
        stale_pr_count = ?,
        attention_score = ?,
        synced_at = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE full_name = ?
    `).run(
      stats.open_pr_count,
      stats.recent_merged_pr_count,
      stats.failing_pr_count,
      stats.stale_pr_count,
      attentionScore,
      syncedAt,
      repoFullName
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getPullRequests(): PullRequest[] {
  const rows = db
    .prepare("SELECT * FROM pull_requests ORDER BY attention_score DESC, updated_at DESC")
    .all() as PullRequestRow[];
  return rows.map(prFromRow);
}

export function saveReport(report: Omit<DailyReport, "id" | "createdAt">): DailyReport {
  const result = db
    .prepare(
      "INSERT INTO reports (language, run_date, title, summary, items_json) VALUES (?, ?, ?, ?, ?)"
    )
    .run(report.language, report.runDate, report.title, report.summary, JSON.stringify(report.items));

  const id = Number(result.lastInsertRowid);
  const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(id) as ReportRow;
  return reportFromRow(row);
}

export function getLatestReport(language?: Language): DailyReport | undefined {
  const row = language
    ? (db
        .prepare("SELECT * FROM reports WHERE language = ? ORDER BY created_at DESC, id DESC LIMIT 1")
        .get(language) as ReportRow | undefined)
    : (db
        .prepare("SELECT * FROM reports ORDER BY created_at DESC, id DESC LIMIT 1")
        .get() as ReportRow | undefined);
  return row ? reportFromRow(row) : undefined;
}
