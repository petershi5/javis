import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Database,
  FileText,
  FolderGit,
  GitPullRequest,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import type { DailyReport, GhHealth, Language, PullRequest, Repository, Subscription, SyncMode } from "../shared/types";

type View = "dashboard" | "repos" | "prs" | "report";
type PrFilter = "attention" | "all" | "merged" | "closed" | "failed" | "stale" | "review" | "draft";

const copy = {
  zh: {
    common: {
      never: "从未",
      unknown: "未知",
      unknownAuthor: "未知作者",
      brandSubtitle: "GitHub 工作台"
    },
    nav: { dashboard: "总览", repos: "Repos", prs: "PR 中心", report: "日报" },
    title: { dashboard: "今日总览", repos: "Repo 管理", prs: "PR 中心", report: "每日分析报告" },
    status: { disconnected: "gh 未连接", ready: "GitHub 已连接", auth: "需要 gh auth login" },
    actions: {
      refresh: "刷新缓存",
      fastSync: "快速同步",
      fullSync: "完整同步",
      generate: "生成日报",
      regenerate: "重新生成",
      open: "打开",
      viewPrs: "查看 PR",
      subscribe: "订阅",
      fastSyncSubscription: "快速同步订阅源",
      fullSyncSubscription: "完整同步订阅源",
      syncRepo: "快速同步仓库",
      fastShort: "快速",
      fullShort: "完整"
    },
    loading: "Javis 正在读取本地缓存",
    metrics: {
      repos: "关注 repo",
      openPr: "开放 PR",
      merged: "最近合并",
      attention: "需要关注",
      failed: "CI 失败",
      stale: "停滞 PR"
    },
    dashboard: {
      assistant: "个人 GitHub 助手",
      attentionQueue: "关注队列",
      lookFirst: "今天先看",
      dailyBrief: "每日简报",
      latestReport: "最新日报",
      repositories: "仓库",
      heat: "关注热度",
      noReportTitle: "还没有日报",
      noReportBody: "同步 repo 后生成第一份 Javis 每日报告。",
      noQueueTitle: "队列为空",
      noQueueBody: "当前没有高优先级 PR。"
    },
    repos: {
      source: "订阅源",
      group: "分组",
      groupPlaceholder: "Inbox 或工作流名称",
      sourcePlaceholder: "https://github.com/petershi5 或 owner/repo",
      subscriptions: "订阅",
      observers: "观察源",
      tracked: "已发现仓库",
      commonRepos: "常用 repo",
      chooseHint: "快速同步会先发现 repo 基础信息。只勾选你感兴趣的 repo，Javis 才会同步它们的 PR 并纳入日报。",
      showInterestedOnly: "只看关注 repo",
      watch: "关注",
      ownerMode: "org/owner",
      repoMode: "repo",
      private: "私有",
      statRepos: "仓库",
      statPr: "PR",
      statFail: "失败",
      statScore: "分数",
      noSubscriptionsTitle: "还没有订阅源",
      noSubscriptionsBody: "订阅一个 org、owner 或 repo 后，Javis 会持续观察开放与已合并 PR。",
      noReposTitle: "还没有 repo",
      noReposBody: "添加 owner/repo 后开始同步 PR 和 CI 状态。",
      noDescription: "暂无描述",
      active: "启用",
      paused: "暂停"
    },
    pr: {
      filters: {
        attention: "需要关注",
        all: "全部",
        merged: "已合并",
        closed: "已关闭",
        failed: "CI 失败",
        stale: "停滞",
        review: "评审",
        draft: "草稿"
      },
      emptyTitle: "没有匹配的 PR",
      emptyBody: "切换过滤器或同步 repo 后再看。",
      mergedStatus: "已合并",
      closedStatus: "已关闭",
      openStatus: "开放",
      noChecks: "无检查"
    },
    report: {
      eyebrow: "每日 Repo 分析",
      fallbackTitle: "Javis 每日报告",
      empty: "还没有可展示的报告。",
      noReportTitle: "还没有日报",
      noReportBody: "同步常用 repo 后，Javis 会生成一份短报告。",
      kind: { action: "操作", change: "变化", risk: "风险", highlight: "信号", suggestion: "下一步" }
    },
    errors: {
      load: "加载失败",
      action: "操作失败",
      partialSync: (repos: number, failures: number) =>
        `已导入 ${repos} 个 repo，其中 ${failures} 个同步失败；稍后可以点快速同步重试。`
    }
  },
  en: {
    common: {
      never: "never",
      unknown: "unknown",
      unknownAuthor: "unknown author",
      brandSubtitle: "GitHub Ops"
    },
    nav: { dashboard: "Overview", repos: "Repos", prs: "PR Center", report: "Report" },
    title: { dashboard: "Today", repos: "Repo Management", prs: "PR Center", report: "Daily Report" },
    status: { disconnected: "gh disconnected", ready: "GitHub ready", auth: "Run gh auth login" },
    actions: {
      refresh: "Refresh cache",
      fastSync: "Fast sync",
      fullSync: "Full sync",
      generate: "Generate report",
      regenerate: "Regenerate",
      open: "Open",
      viewPrs: "View PRs",
      subscribe: "Subscribe",
      fastSyncSubscription: "Fast sync subscription",
      fullSyncSubscription: "Full sync subscription",
      syncRepo: "Fast sync repo",
      fastShort: "Fast",
      fullShort: "Full"
    },
    loading: "Javis is loading the local cache",
    metrics: {
      repos: "Tracked repos",
      openPr: "Open PR",
      merged: "Recently merged",
      attention: "Needs attention",
      failed: "CI failed",
      stale: "Stale PR"
    },
    dashboard: {
      assistant: "Personal GitHub Assistant",
      attentionQueue: "Attention Queue",
      lookFirst: "Start here",
      dailyBrief: "Daily Brief",
      latestReport: "Latest report",
      repositories: "Repositories",
      heat: "Attention heat",
      noReportTitle: "No report yet",
      noReportBody: "Sync repos, then generate the first Javis Daily Report.",
      noQueueTitle: "Queue is empty",
      noQueueBody: "There are no high-priority PRs right now."
    },
    repos: {
      source: "Subscription source",
      group: "Group",
      groupPlaceholder: "Inbox or workflow name",
      sourcePlaceholder: "https://github.com/petershi5 or owner/repo",
      subscriptions: "Subscriptions",
      observers: "Watch sources",
      tracked: "Tracked Repositories",
      commonRepos: "Tracked repos",
      chooseHint: "Fast sync first discovers repo basics. Check only the repos you care about; Javis will sync PRs and reports only for those repos.",
      showInterestedOnly: "Show watched only",
      watch: "Watch",
      ownerMode: "org/owner",
      repoMode: "repo",
      private: "Private",
      statRepos: "Repos",
      statPr: "PR",
      statFail: "Fail",
      statScore: "Score",
      noSubscriptionsTitle: "No subscriptions yet",
      noSubscriptionsBody: "Subscribe to an org, owner, or repo, and Javis will watch open and merged PRs.",
      noReposTitle: "No repos yet",
      noReposBody: "Add owner/repo to start syncing PR and CI status.",
      noDescription: "No description",
      active: "Active",
      paused: "Paused"
    },
    pr: {
      filters: {
        attention: "Needs attention",
        all: "All",
        merged: "Merged",
        closed: "Closed",
        failed: "CI failed",
        stale: "Stale",
        review: "Review",
        draft: "Draft"
      },
      emptyTitle: "No matching PRs",
      emptyBody: "Try another filter or sync repos first.",
      mergedStatus: "Merged",
      closedStatus: "Closed",
      openStatus: "Open",
      noChecks: "No checks"
    },
    report: {
      eyebrow: "Daily Repo Analysis",
      fallbackTitle: "Javis Daily Report",
      empty: "No report to show yet.",
      noReportTitle: "No report yet",
      noReportBody: "Sync tracked repos, then Javis can generate a short report.",
      kind: { action: "Action", change: "Change", risk: "Risk", highlight: "Signal", suggestion: "Next" }
    },
    errors: {
      load: "Failed to load",
      action: "Action failed",
      partialSync: (repos: number, failures: number) =>
        `Imported ${repos} repos; ${failures} failed to sync. You can retry with Fast sync later.`
    }
  }
} as const;

type Copy = (typeof copy)[Language];

const navIcons: Record<View, typeof Database> = {
  dashboard: Database,
  repos: FolderGit,
  prs: GitPullRequest,
  report: FileText
};

const prFilterValues: PrFilter[] = ["attention", "all", "merged", "closed", "failed", "stale", "review", "draft"];

function formatDate(value?: string | null, language: Language = "zh"): string {
  if (!value) {
    return copy[language].common.never;
  }
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-US", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function clsx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function reasonLabel(reason: string, language: Language): string {
  if (language === "zh") {
    const map: Record<string, string> = {
      "需要 review": "需要评审",
      "需要评审": "需要评审",
      "等待 reviewer": "等待评审人",
      "等待评审人": "等待评审人",
      Draft: "草稿",
      "草稿": "草稿",
      "最近 merged": "最近合并",
      "最近合并": "最近合并",
      "最近 closed": "最近关闭",
      "最近关闭": "最近关闭"
    };
    return map[reason] ?? reason;
  }

  const map: Record<string, string> = {
    "CI 失败": "CI failed",
    "CI 等待中": "CI pending",
    "需要 review": "review required",
    "需要评审": "review required",
    "有修改请求": "changes requested",
    "存在冲突": "merge conflict",
    "停滞超过 7 天": "stale > 7 days",
    "讨论活跃": "active discussion",
    "等待 reviewer": "waiting reviewer",
    "等待评审人": "waiting reviewer",
    Draft: "draft",
    "草稿": "draft",
    "普通开放 PR": "regular open PR",
    "最近 merged": "recently merged",
    "最近合并": "recently merged",
    "最近 closed": "recently closed",
    "最近关闭": "recently closed"
  };
  return map[reason] ?? reason;
}

function statusSummaryLabel(summary: string, t: Copy): string {
  if (summary === "No checks") {
    return t.pr.noChecks;
  }
  if (t === copy.zh) {
    const failed = summary.match(/^(\d+) failed \/ (\d+) checks$/);
    if (failed) {
      return `${failed[1]} 个失败 / ${failed[2]} 个检查`;
    }
    const pending = summary.match(/^(\d+) pending \/ (\d+) checks$/);
    if (pending) {
      return `${pending[1]} 个等待 / ${pending[2]} 个检查`;
    }
    const passing = summary.match(/^(\d+) passing checks$/);
    if (passing) {
      return `${passing[1]} 个检查通过`;
    }
  }
  return summary;
}

export function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const stored = window.localStorage.getItem("javis-language");
    return stored === "en" ? "en" : "zh";
  });
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [filter, setFilter] = useState<PrFilter>("attention");
  const [health, setHealth] = useState<GhHealth | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [pullRequests, setPullRequests] = useState<PullRequest[]>([]);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [scanTargetInput, setScanTargetInput] = useState("https://github.com/petershi5");
  const [groupInput, setGroupInput] = useState("Inbox");
  const [showInterestedOnly, setShowInterestedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = copy[language];

  const interestedRepoNames = useMemo(
    () => new Set(repositories.filter((repo) => repo.isInterested).map((repo) => repo.fullName)),
    [repositories]
  );

  const metrics = useMemo(() => {
    const relevantPrs = pullRequests.filter((pr) => interestedRepoNames.has(pr.repoFullName));
    const open = relevantPrs.filter((pr) => pr.state === "OPEN");
    const merged = relevantPrs.filter((pr) => pr.state === "MERGED").length;
    const failed = open.filter((pr) => pr.statusState === "failure").length;
    const stale = open.filter((pr) => pr.reasons.includes("停滞超过 7 天")).length;
    const attention = open.filter((pr) => pr.attentionScore >= 35).length;
    return {
      repositories: interestedRepoNames.size,
      openPullRequests: open.length,
      mergedPullRequests: merged,
      failed,
      stale,
      attention
    };
  }, [interestedRepoNames, pullRequests]);

  const filteredPrs = useMemo(() => {
    const sorted = pullRequests
      .filter((pr) => interestedRepoNames.has(pr.repoFullName))
      .sort((a, b) => b.attentionScore - a.attentionScore);
    switch (filter) {
      case "merged":
        return sorted.filter((pr) => pr.state === "MERGED");
      case "closed":
        return sorted.filter((pr) => pr.state === "CLOSED");
      case "failed":
        return sorted.filter((pr) => pr.state === "OPEN" && pr.statusState === "failure");
      case "stale":
        return sorted.filter((pr) => pr.state === "OPEN" && pr.reasons.includes("停滞超过 7 天"));
      case "review":
        return sorted.filter((pr) => pr.state === "OPEN" && pr.reasons.some((reason) => reason.toLowerCase().includes("review")));
      case "draft":
        return sorted.filter((pr) => pr.state === "OPEN" && pr.isDraft);
      case "attention":
        return sorted.filter((pr) => pr.state === "OPEN" && pr.attentionScore >= 35);
      default:
        return sorted;
    }
  }, [filter, interestedRepoNames, pullRequests]);

  const topAttention = useMemo(() => filteredPrs.slice(0, 5), [filteredPrs]);

  async function refreshAll(nextLanguage = language) {
    setError(null);
    const [healthResult, subscriptionsResult, reposResult, prsResult, reportResult] = await Promise.all([
      api.health(),
      api.subscriptions(),
      api.repositories(),
      api.pullRequests(),
      api.latestReport(nextLanguage)
    ]);
    setHealth(healthResult);
    setSubscriptions(subscriptionsResult);
    setRepositories(reposResult);
    setPullRequests(prsResult);
    setReport(reportResult);
  }

  useEffect(() => {
    refreshAll()
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t.errors.load);
      })
      .finally(() => setLoading(false));
    // Run only once with the initial language from localStorage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runBusy(label: string, task: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.action);
    } finally {
      setBusy(null);
    }
  }

  async function handleLanguageChange(nextLanguage: Language) {
    setLanguage(nextLanguage);
    window.localStorage.setItem("javis-language", nextLanguage);
    setReport(await api.latestReport(nextLanguage));
  }

  async function handleScanTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = scanTargetInput.trim();
    if (!target) {
      return;
    }

    await runBusy("scan-target", async () => {
      await api.subscribeTarget(target, groupInput);
      await refreshAll();
    });
  }

  async function handleSyncAll(syncMode: SyncMode) {
    await runBusy(`sync-all-${syncMode}`, async () => {
      const results = await api.syncAll(syncMode);
      await refreshAll();
      const failures = results
        .filter((result): result is Extract<typeof result, { failures: unknown[] }> => "failures" in result)
        .reduce((sum, result) => sum + result.failures.length, 0);
      const repos = results
        .filter((result): result is Extract<typeof result, { repositories: unknown[] }> => "repositories" in result)
        .reduce((sum, result) => sum + result.repositories.length, 0);
      if (failures > 0) {
        setError(t.errors.partialSync(repos, failures));
      }
    });
  }

  async function handleSyncRepo(repo: Repository) {
    await runBusy(`sync-${repo.id}-fast`, async () => {
      await api.syncRepository(repo.id, "fast");
      await refreshAll();
    });
  }

  async function handleRepositoryInterest(repo: Repository, isInterested: boolean) {
    await runBusy(`interest-${repo.id}`, async () => {
      await api.updateRepositoryInterest(repo.id, isInterested);
      await refreshAll();
    });
  }

  async function handleSyncSubscription(subscription: Subscription, syncMode: SyncMode) {
    await runBusy(`sync-subscription-${subscription.id}-${syncMode}`, async () => {
      const result = await api.syncSubscription(subscription.id, syncMode);
      await refreshAll();
      if (result.failures.length > 0) {
        setError(t.errors.partialSync(result.repositories.length, result.failures.length));
      }
    });
  }

  async function handleGenerateReport() {
    await runBusy("report", async () => {
      setReport(await api.generateReport(language));
      setActiveView("report");
      await Promise.all([api.repositories().then(setRepositories), api.pullRequests().then(setPullRequests)]);
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">J</div>
          <div>
            <strong>Javis</strong>
            <span>{t.common.brandSubtitle}</span>
          </div>
        </div>

        <nav className="nav-list">
          {(Object.keys(navIcons) as View[]).map((view) => {
            const Icon = navIcons[view];
            const label = t.nav[view];
            return (
              <button
                key={view}
                className={clsx("nav-button", activeView === view && "active")}
                aria-label={label}
                onClick={() => setActiveView(view)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-status">
          <span className={clsx("status-dot", health?.authenticated && "ok")} />
          <div>
            <strong>{health?.authenticated ? health.viewer?.login : t.status.disconnected}</strong>
            <span>{health?.authenticated ? t.status.ready : t.status.auth}</span>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">{t.dashboard.assistant}</p>
            <h1>{activeTitle(activeView, t)}</h1>
          </div>
          <div className="topbar-actions">
            <button
              className="secondary-button compact-language"
              onClick={() => void handleLanguageChange(language === "zh" ? "en" : "zh")}
            >
              <span>{language === "zh" ? "EN" : "中文"}</span>
            </button>
            <button className="icon-button" title={t.actions.refresh} onClick={() => void refreshAll()}>
              <RefreshCw size={18} />
            </button>
            <button className="primary-button" onClick={() => void handleSyncAll("fast")} disabled={Boolean(busy)}>
              {busy === "sync-all-fast" ? <Loader2 className="spin" size={18} /> : <RefreshCw size={18} />}
              <span>{t.actions.fastSync}</span>
            </button>
            <button className="secondary-button" onClick={() => void handleSyncAll("full")} disabled={Boolean(busy)}>
              {busy === "sync-all-full" ? <Loader2 className="spin" size={18} /> : <RefreshCw size={18} />}
              <span>{t.actions.fullSync}</span>
            </button>
            <button className="secondary-button" onClick={() => void handleGenerateReport()} disabled={Boolean(busy)}>
              {busy === "report" ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}
              <span>{t.actions.generate}</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="banner error">
            <ShieldAlert size={18} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="loading-state">
            <Loader2 className="spin" size={28} />
            <span>{t.loading}</span>
          </div>
        ) : (
          <>
            {activeView === "dashboard" && (
              <Dashboard
                metrics={metrics}
                repositories={repositories}
                topAttention={topAttention}
                report={report}
                language={language}
                t={t}
                onOpenPrs={() => setActiveView("prs")}
                onOpenReport={() => setActiveView("report")}
              />
            )}
            {activeView === "repos" && (
              <RepositoriesView
                repositories={repositories}
                subscriptions={subscriptions}
                showInterestedOnly={showInterestedOnly}
                scanTargetInput={scanTargetInput}
                groupInput={groupInput}
                busy={busy}
                language={language}
                t={t}
                onScanTargetInput={setScanTargetInput}
                onGroupInput={setGroupInput}
                onShowInterestedOnlyChange={setShowInterestedOnly}
                onRepositoryInterest={handleRepositoryInterest}
                onScanTarget={handleScanTarget}
                onSyncSubscription={handleSyncSubscription}
                onSyncRepo={handleSyncRepo}
              />
            )}
            {activeView === "prs" && (
              <PullRequestsView
                filter={filter}
                filters={prFilterValues.map((value) => ({ value, label: t.pr.filters[value] }))}
                pullRequests={filteredPrs}
                language={language}
                t={t}
                onFilterChange={setFilter}
              />
            )}
            {activeView === "report" && <ReportView report={report} onGenerate={handleGenerateReport} busy={busy} t={t} />}
          </>
        )}
      </main>
    </div>
  );
}

function activeTitle(view: View, t: Copy): string {
  return t.title[view];
}

function Dashboard({
  metrics,
  repositories,
  topAttention,
  report,
  language,
  t,
  onOpenPrs,
  onOpenReport
}: {
  metrics: {
    repositories: number;
    openPullRequests: number;
    mergedPullRequests: number;
    failed: number;
    stale: number;
    attention: number;
  };
  repositories: Repository[];
  topAttention: PullRequest[];
  report: DailyReport | null;
  language: Language;
  t: Copy;
  onOpenPrs: () => void;
  onOpenReport: () => void;
}) {
  return (
    <div className="view-stack">
      <section className="metric-grid">
        <Metric icon={FolderGit} label={t.metrics.repos} value={metrics.repositories} tone="blue" />
        <Metric icon={GitPullRequest} label={t.metrics.openPr} value={metrics.openPullRequests} tone="green" />
        <Metric icon={CheckCircle2} label={t.metrics.merged} value={metrics.mergedPullRequests} tone="blue" />
        <Metric icon={AlertTriangle} label={t.metrics.attention} value={metrics.attention} tone="amber" />
        <Metric icon={ShieldAlert} label={t.metrics.failed} value={metrics.failed} tone="red" />
        <Metric icon={Clock3} label={t.metrics.stale} value={metrics.stale} tone="slate" />
      </section>

      <section className="split-layout">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{t.dashboard.attentionQueue}</p>
              <h2>{t.dashboard.lookFirst}</h2>
            </div>
            <button className="ghost-button" onClick={onOpenPrs}>
              <Search size={16} />
              <span>{t.actions.viewPrs}</span>
            </button>
          </div>
          <PrListCompact prs={topAttention} t={t} />
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{t.dashboard.dailyBrief}</p>
              <h2>{t.dashboard.latestReport}</h2>
            </div>
            <button className="ghost-button" onClick={onOpenReport}>
              <FileText size={16} />
              <span>{t.actions.open}</span>
            </button>
          </div>
          {report ? (
            <div className="report-preview">
              <strong>{report.title}</strong>
              <p>{report.summary}</p>
              <span>{formatDate(report.createdAt, language)}</span>
            </div>
          ) : (
            <EmptyState title={t.dashboard.noReportTitle} body={t.dashboard.noReportBody} />
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t.dashboard.repositories}</p>
            <h2>{t.dashboard.heat}</h2>
          </div>
        </div>
        <RepoRows repositories={repositories.slice(0, 8)} compact language={language} t={t} />
      </section>
    </div>
  );
}

function RepositoriesView({
  repositories,
  subscriptions,
  showInterestedOnly,
  scanTargetInput,
  groupInput,
  busy,
  language,
  t,
  onScanTargetInput,
  onGroupInput,
  onShowInterestedOnlyChange,
  onRepositoryInterest,
  onScanTarget,
  onSyncSubscription,
  onSyncRepo
}: {
  repositories: Repository[];
  subscriptions: Subscription[];
  showInterestedOnly: boolean;
  scanTargetInput: string;
  groupInput: string;
  busy: string | null;
  language: Language;
  t: Copy;
  onScanTargetInput: (value: string) => void;
  onGroupInput: (value: string) => void;
  onShowInterestedOnlyChange: (value: boolean) => void;
  onRepositoryInterest: (repo: Repository, isInterested: boolean) => void;
  onScanTarget: (event: FormEvent<HTMLFormElement>) => void;
  onSyncSubscription: (subscription: Subscription, syncMode: SyncMode) => void;
  onSyncRepo: (repo: Repository) => void;
}) {
  const visibleRepositories = showInterestedOnly
    ? repositories.filter((repo) => repo.isInterested)
    : repositories;

  return (
    <div className="view-stack">
      <form className="repo-form" onSubmit={onScanTarget}>
        <label>
          <span>{t.repos.source}</span>
          <input
            value={scanTargetInput}
            onChange={(event) => onScanTargetInput(event.target.value)}
            placeholder={t.repos.sourcePlaceholder}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </label>
        <label>
          <span>{t.repos.group}</span>
          <input
            value={groupInput}
            onChange={(event) => onGroupInput(event.target.value)}
            placeholder={t.repos.groupPlaceholder}
          />
        </label>
        <button className="primary-button" type="submit" disabled={Boolean(busy)}>
          {busy === "scan-target" ? <Loader2 className="spin" size={18} /> : <Plus size={18} />}
          <span>{t.actions.subscribe}</span>
        </button>
      </form>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t.repos.subscriptions}</p>
            <h2>{t.repos.observers}</h2>
          </div>
        </div>
        <p className="panel-note">{t.repos.chooseHint}</p>
        <SubscriptionRows
          subscriptions={subscriptions}
          busy={busy}
          language={language}
          t={t}
          onSyncSubscription={onSyncSubscription}
        />
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t.repos.tracked}</p>
            <h2>{t.repos.commonRepos}</h2>
          </div>
          <label className="filter-toggle">
            <input
              type="checkbox"
              checked={showInterestedOnly}
              onChange={(event) => onShowInterestedOnlyChange(event.target.checked)}
            />
            <span>{t.repos.showInterestedOnly}</span>
          </label>
        </div>
        <RepoRows
          repositories={visibleRepositories}
          onSyncRepo={onSyncRepo}
          onRepositoryInterest={onRepositoryInterest}
          busy={busy}
          language={language}
          t={t}
          showInterestControls
        />
      </section>
    </div>
  );
}

function SubscriptionRows({
  subscriptions,
  busy,
  language,
  t,
  onSyncSubscription
}: {
  subscriptions: Subscription[];
  busy: string | null;
  language: Language;
  t: Copy;
  onSyncSubscription: (subscription: Subscription, syncMode: SyncMode) => void;
}) {
  if (subscriptions.length === 0) {
    return <EmptyState title={t.repos.noSubscriptionsTitle} body={t.repos.noSubscriptionsBody} />;
  }

  return (
    <div className="repo-table">
      {subscriptions.map((subscription) => (
        <article className="repo-row" key={subscription.id}>
          <div className="repo-main">
            <div className="repo-title">
              <span className="language-dot" style={{ background: subscription.mode === "owner" ? "#2563eb" : "#148567" }} />
              <span>{subscription.target}</span>
              <span className="pill">{subscription.mode === "owner" ? t.repos.ownerMode : t.repos.repoMode}</span>
            </div>
            <p>{subscription.groupName}</p>
          </div>
          <div className="repo-stats">
            <Stat label={t.repos.statRepos} value={subscription.repoCount} />
            <Stat label={t.repos.statFail} value={subscription.failureCount} />
          </div>
          <div className="repo-meta">
            <span>{subscription.enabled ? t.repos.active : t.repos.paused}</span>
            <span>{formatDate(subscription.lastSyncedAt, language)}</span>
          </div>
          <div className="row-actions">
            <button
              className="secondary-button small-action"
              title={t.actions.fastSyncSubscription}
              onClick={() => onSyncSubscription(subscription, "fast")}
              disabled={busy === `sync-subscription-${subscription.id}-fast`}
            >
              {busy === `sync-subscription-${subscription.id}-fast` ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <RefreshCw size={15} />
              )}
              <span>{t.actions.fastShort}</span>
            </button>
            <button
              className="secondary-button small-action"
              title={t.actions.fullSyncSubscription}
              onClick={() => onSyncSubscription(subscription, "full")}
              disabled={busy === `sync-subscription-${subscription.id}-full`}
            >
              {busy === `sync-subscription-${subscription.id}-full` ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <RefreshCw size={15} />
              )}
              <span>{t.actions.fullShort}</span>
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

function PullRequestsView({
  filter,
  filters,
  pullRequests,
  language,
  t,
  onFilterChange
}: {
  filter: PrFilter;
  filters: Array<{ value: PrFilter; label: string }>;
  pullRequests: PullRequest[];
  language: Language;
  t: Copy;
  onFilterChange: (value: PrFilter) => void;
}) {
  return (
    <div className="view-stack">
      <div className="segment-control">
        {filters.map((item) => (
          <button
            key={item.value}
            className={clsx(filter === item.value && "active")}
            onClick={() => onFilterChange(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <section className="panel">
        <PrTable prs={pullRequests} language={language} t={t} />
      </section>
    </div>
  );
}

function ReportView({
  report,
  busy,
  t,
  onGenerate
}: {
  report: DailyReport | null;
  busy: string | null;
  t: Copy;
  onGenerate: () => void;
}) {
  return (
    <div className="view-stack">
      <section className="report-hero">
        <div>
          <p className="eyebrow">{t.report.eyebrow}</p>
          <h2>{report?.title ?? t.report.fallbackTitle}</h2>
          <p>{report?.summary ?? t.report.empty}</p>
        </div>
        <button className="primary-button" onClick={onGenerate} disabled={Boolean(busy)}>
          {busy === "report" ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}
          <span>{t.actions.regenerate}</span>
        </button>
      </section>

      <section className="report-list">
        {report ? (
          report.items.map((item, index) => (
            <article className={clsx("report-item", item.kind)} key={`${item.kind}-${item.title}-${index}`}>
              <div className="report-kind">{kindLabel(item.kind, t)}</div>
              <div>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
              {item.url && (
                <a className="icon-button" href={item.url} target="_blank" rel="noreferrer" title="GitHub">
                  <ArrowUpRight size={18} />
                </a>
              )}
            </article>
          ))
        ) : (
          <EmptyState title={t.report.noReportTitle} body={t.report.noReportBody} />
        )}
      </section>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  tone
}: {
  icon: typeof FolderGit;
  label: string;
  value: number;
  tone: "blue" | "green" | "amber" | "red" | "slate";
}) {
  return (
    <article className={clsx("metric", tone)}>
      <Icon size={20} />
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function RepoRows({
  repositories,
  compact,
  busy,
  language,
  t,
  showInterestControls,
  onRepositoryInterest,
  onSyncRepo
}: {
  repositories: Repository[];
  compact?: boolean;
  busy?: string | null;
  language: Language;
  t: Copy;
  showInterestControls?: boolean;
  onRepositoryInterest?: (repo: Repository, isInterested: boolean) => void;
  onSyncRepo?: (repo: Repository) => void;
}) {
  if (repositories.length === 0) {
    return <EmptyState title={t.repos.noReposTitle} body={t.repos.noReposBody} />;
  }

  return (
    <div className="repo-table">
      {repositories.map((repo) => (
        <article className="repo-row" key={repo.id}>
          <div className="repo-main">
            <div className="repo-title">
              {showInterestControls && (
                <label className="watch-toggle">
                  <input
                    type="checkbox"
                    checked={repo.isInterested}
                    disabled={busy === `interest-${repo.id}`}
                    onChange={(event) => onRepositoryInterest?.(repo, event.target.checked)}
                  />
                  <span>{t.repos.watch}</span>
                </label>
              )}
              <span className="language-dot" style={{ background: repo.primaryLanguageColor ?? "#94a3b8" }} />
              <a href={repo.url ?? "#"} target="_blank" rel="noreferrer">
                {repo.fullName}
              </a>
              {repo.isPrivate && <span className="pill">{t.repos.private}</span>}
            </div>
            {!compact && <p>{repo.description || t.repos.noDescription}</p>}
          </div>
          <div className="repo-stats">
            <Stat label={t.repos.statPr} value={repo.openPrCount} />
            <Stat label={t.repos.statFail} value={repo.failingPrCount} />
            <Stat label={t.repos.statScore} value={repo.attentionScore} />
          </div>
          <div className="repo-meta">
            <span>{repo.groupName}</span>
            <span>{formatDate(repo.syncedAt, language)}</span>
          </div>
          {onSyncRepo && (
            <button
              className="icon-button"
              title={t.actions.syncRepo}
              onClick={() => onSyncRepo(repo)}
              disabled={busy === `sync-${repo.id}-fast`}
            >
              {busy === `sync-${repo.id}-fast` ? <Loader2 className="spin" size={17} /> : <RefreshCw size={17} />}
            </button>
          )}
        </article>
      ))}
    </div>
  );
}

function PrListCompact({ prs, t }: { prs: PullRequest[]; t: Copy }) {
  if (prs.length === 0) {
    return <EmptyState title={t.dashboard.noQueueTitle} body={t.dashboard.noQueueBody} />;
  }

  return (
    <div className="compact-list">
      {prs.map((pr) => (
        <a className="compact-pr" href={pr.url} target="_blank" rel="noreferrer" key={pr.id}>
          <span className={clsx("check-state", pr.statusState)} />
          <div>
            <strong>
              {pr.repoFullName} #{pr.number}
            </strong>
            <p>{pr.title}</p>
          </div>
          <span className="score">{pr.attentionScore}</span>
        </a>
      ))}
    </div>
  );
}

function PrTable({ prs, language, t }: { prs: PullRequest[]; language: Language; t: Copy }) {
  if (prs.length === 0) {
    return <EmptyState title={t.pr.emptyTitle} body={t.pr.emptyBody} />;
  }

  return (
    <div className="pr-table">
      {prs.map((pr) => (
        <article className="pr-row" key={pr.id}>
          <div className="pr-score">
            <span>{pr.attentionScore}</span>
          </div>
          <div className="pr-body">
            <div className="pr-title-line">
              <a href={pr.url} target="_blank" rel="noreferrer">
                {pr.title}
              </a>
              <span>#{pr.number}</span>
            </div>
            <div className="pr-subline">
              <span>{pr.repoFullName}</span>
              <span>{pr.author ?? t.common.unknownAuthor}</span>
              <span>{pr.state === "MERGED" ? t.pr.mergedStatus : pr.state === "CLOSED" ? t.pr.closedStatus : t.pr.openStatus}</span>
              <span>{formatDate(pr.mergedAt ?? pr.closedAt ?? pr.updatedAt, language)}</span>
            </div>
            <div className="reason-list">
              {pr.reasons.map((reason) => (
                <span className="pill" key={reason}>
                  {reasonLabel(reason, language)}
                </span>
              ))}
            </div>
          </div>
          <div className="pr-status">
            <StatusBadge pr={pr} t={t} />
            <span>
              +{pr.additions} / -{pr.deletions}
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

function StatusBadge({ pr, t }: { pr: PullRequest; t: Copy }) {
  if (pr.state === "MERGED") {
    return (
      <span className="status-badge success">
        <CheckCircle2 size={15} />
        {t.pr.mergedStatus}
      </span>
    );
  }

  if (pr.state === "CLOSED") {
    return (
      <span className="status-badge unknown">
        <Clock3 size={15} />
        {t.pr.closedStatus}
      </span>
    );
  }

  const state = pr.statusState;
  const label = statusSummaryLabel(pr.statusSummary, t);
  const Icon = state === "success" ? CheckCircle2 : state === "failure" ? ShieldAlert : Clock3;
  return (
    <span className={clsx("status-badge", state)}>
      <Icon size={15} />
      {label}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <span className="stat">
      <small>{label}</small>
      <strong>{value}</strong>
    </span>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <Database size={22} />
      <strong>{title}</strong>
      <span>{body}</span>
    </div>
  );
}

function kindLabel(kind: DailyReport["items"][number]["kind"], t: Copy): string {
  return t.report.kind[kind];
}
