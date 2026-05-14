import type { DailyReport, Language, PullRequest, ReportItem, Repository } from "../shared/types.js";

function todayString(): string {
  return new Intl.DateTimeFormat("en-CA").format(new Date());
}

function formatRepo(repo: Repository): string {
  return repo.fullName;
}

function topPrTitle(pr: PullRequest): string {
  return `${pr.repoFullName} #${pr.number}`;
}

function recentlyMerged(pr: PullRequest): boolean {
  return pr.state === "MERGED";
}

function categoryForTitle(title: string, language: Language): string {
  const normalized = title.toLowerCase();
  const labels = {
    fix: language === "zh" ? "修复" : "fixes",
    feature: language === "zh" ? "新能力" : "features",
    docs: language === "zh" ? "文档" : "docs",
    tests: language === "zh" ? "测试" : "tests",
    maintenance: language === "zh" ? "维护" : "maintenance",
    ui: language === "zh" ? "界面" : "UI",
    product: language === "zh" ? "产品/代码推进" : "product/code work"
  };

  if (/\b(fix|bug|hotfix|repair|resolve|patch)\b/.test(normalized)) {
    return labels.fix;
  }
  if (/\b(feat|feature|add|support|enable|implement)\b/.test(normalized)) {
    return labels.feature;
  }
  if (/\b(doc|docs|readme|guide)\b/.test(normalized)) {
    return labels.docs;
  }
  if (/\b(test|spec|coverage)\b/.test(normalized)) {
    return labels.tests;
  }
  if (/\b(refactor|cleanup|chore|deps|upgrade|bump)\b/.test(normalized)) {
    return labels.maintenance;
  }
  if (/\b(ui|style|layout|design|css)\b/.test(normalized)) {
    return labels.ui;
  }
  return labels.product;
}

function summarizeCategories(prs: PullRequest[], language: Language): string {
  const counts = new Map<string, number>();
  for (const pr of prs) {
    const category = categoryForTitle(pr.title, language);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([category, count]) => (language === "zh" ? `${category} ${count} 个` : `${count} ${category}`))
    .join(language === "zh" ? "，" : ", ");
}

function translateReason(reason: string, language: Language): string {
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
    "停滞超过 7 天": "stale for more than 7 days",
    "讨论活跃": "active discussion",
    "等待 reviewer": "waiting for reviewer",
    "等待评审人": "waiting for reviewer",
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

function joinList(parts: string[], language: Language): string {
  return parts.join(language === "zh" ? "，" : ", ");
}

function enPlural(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function buildDailyReport(
  repos: Repository[],
  prs: PullRequest[],
  language: Language = "zh"
): Omit<DailyReport, "id" | "createdAt"> {
  const runDate = todayString();
  const items: ReportItem[] = [];
  const openPrs = prs.filter((pr) => pr.state === "OPEN");
  const mergedPrs = prs.filter(recentlyMerged).sort((a, b) => {
    const left = new Date(a.mergedAt ?? a.updatedAt).getTime();
    const right = new Date(b.mergedAt ?? b.updatedAt).getTime();
    return right - left;
  });
  const closedPrs = prs.filter((pr) => pr.state === "CLOSED");
  const needsAttention = openPrs
    .filter((pr) => pr.attentionScore >= 35)
    .sort((a, b) => b.attentionScore - a.attentionScore)
    .slice(0, 6);

  for (const pr of needsAttention) {
    const reasons = pr.reasons.map((reason) => translateReason(reason, language));
    items.push({
      kind: "action",
      title:
        language === "zh"
          ? `${topPrTitle(pr)} 需要关注`
          : `${topPrTitle(pr)} needs attention`,
      body: language === "zh" ? `${pr.title}。${joinList(reasons, language)}。` : `${pr.title}. ${joinList(reasons, language)}.`,
      repoFullName: pr.repoFullName,
      prNumber: pr.number,
      url: pr.url,
      priority: pr.attentionScore
    });
  }

  const mergedByRepo = new Map<string, PullRequest[]>();
  for (const pr of mergedPrs) {
    const repoPrs = mergedByRepo.get(pr.repoFullName) ?? [];
    repoPrs.push(pr);
    mergedByRepo.set(pr.repoFullName, repoPrs);
  }

  for (const [repoFullName, repoPrs] of [...mergedByRepo.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6)) {
    const additions = repoPrs.reduce((sum, pr) => sum + pr.additions, 0);
    const deletions = repoPrs.reduce((sum, pr) => sum + pr.deletions, 0);
    const representative = repoPrs.slice(0, 3).map((pr) => `#${pr.number} ${pr.title}`).join(language === "zh" ? "；" : "; ");

    items.push({
      kind: "change",
      title:
        language === "zh"
          ? `${repoFullName} 最近合并 ${repoPrs.length} 个 PR`
          : `${repoFullName} merged ${enPlural(repoPrs.length, "recent PR")}`,
      body:
        language === "zh"
          ? `主要集中在 ${summarizeCategories(repoPrs, language)}。代码变化约 +${additions}/-${deletions}。代表 PR：${representative}。`
          : `Main themes: ${summarizeCategories(repoPrs, language)}. Code churn was about +${additions}/-${deletions}. Representative PRs: ${representative}.`,
      repoFullName,
      url: repoPrs[0]?.url,
      priority: 76 + Math.min(20, repoPrs.length * 3)
    });
  }

  const riskyRepos = repos
    .filter((repo) => repo.failingPrCount > 0 || repo.stalePrCount > 0)
    .sort((a, b) => b.attentionScore - a.attentionScore)
    .slice(0, 5);

  for (const repo of riskyRepos) {
    const risks = [
      repo.failingPrCount > 0
        ? language === "zh"
          ? `${repo.failingPrCount} 个 CI 失败 PR`
          : `${enPlural(repo.failingPrCount, "PR")} with failing CI`
        : "",
      repo.stalePrCount > 0
        ? language === "zh"
          ? `${repo.stalePrCount} 个停滞 PR`
          : enPlural(repo.stalePrCount, "stale PR")
        : ""
    ].filter(Boolean);

    items.push({
      kind: "risk",
      title:
        language === "zh"
          ? `${formatRepo(repo)} 有风险信号`
          : `${formatRepo(repo)} has risk signals`,
      body: joinList(risks, language),
      repoFullName: repo.fullName,
      url: repo.url ?? undefined,
      priority: repo.attentionScore
    });
  }

  const activeRepos = repos
    .filter((repo) => repo.openPrCount > 0 || repo.recentMergedPrCount > 0)
    .sort((a, b) => b.openPrCount + b.recentMergedPrCount - (a.openPrCount + a.recentMergedPrCount))
    .slice(0, 4);

  for (const repo of activeRepos) {
    items.push({
      kind: "highlight",
      title:
        language === "zh"
          ? `${formatRepo(repo)} 当前最活跃`
          : `${formatRepo(repo)} is currently active`,
      body:
        language === "zh"
          ? `当前有 ${repo.openPrCount} 个开放 PR，最近合并 ${repo.recentMergedPrCount} 个 PR，默认分支是 ${repo.defaultBranch ?? "未知"}。`
          : `${enPlural(repo.openPrCount, "open PR")}, ${enPlural(repo.recentMergedPrCount, "recently merged PR")}, default branch ${repo.defaultBranch ?? "unknown"}.`,
      repoFullName: repo.fullName,
      url: repo.url ?? undefined,
      priority: repo.openPrCount + repo.recentMergedPrCount
    });
  }

  if (needsAttention.length > 0) {
    const first = needsAttention[0];
    items.push({
      kind: "suggestion",
      title: language === "zh" ? "建议先处理最高优先级 PR" : "Start with the highest-priority PR",
      body:
        language === "zh"
          ? `${topPrTitle(first)} 的关注分是 ${first.attentionScore}，先看它最可能降低今天的噪音。`
          : `${topPrTitle(first)} has an attention score of ${first.attentionScore}. Reviewing it first should reduce the most noise today.`,
      repoFullName: first.repoFullName,
      prNumber: first.number,
      url: first.url,
      priority: first.attentionScore
    });
  } else if (mergedPrs.length > 0) {
    items.push({
      kind: "suggestion",
      title: language === "zh" ? "先浏览最近合并的变化" : "Review the recently merged changes first",
      body:
        language === "zh"
          ? `过去同步窗口内有 ${mergedPrs.length} 个已合并 PR。可以从变化最多的 repo 开始看，快速对齐另一个时区的进展。`
          : `${enPlural(mergedPrs.length, "PR")} ${mergedPrs.length === 1 ? "was" : "were"} merged in the recent sync window. Start with the busiest repo to quickly catch up with the other time zone.`,
      priority: 18
    });
  } else if (repos.length > 0) {
    items.push({
      kind: "suggestion",
      title: language === "zh" ? "今天状态很干净" : "The queue is clean today",
      body:
        language === "zh"
          ? "缓存里没有高优先级 PR，也没有最近合并的 PR。可以同步一次订阅源，再生成新的日报。"
          : "There are no high-priority PRs and no recently merged PRs in the cache. Sync subscriptions and regenerate the report for a fresh read.",
      priority: 10
    });
  } else {
    items.push({
      kind: "suggestion",
      title: language === "zh" ? "添加第一个 repo" : "Add the first repo",
      body:
        language === "zh"
          ? "添加常用 repo 后，Javis 会开始跟踪 PR、CI 和停滞信号。"
          : "After you add a repo, Javis will start tracking PRs, CI, and stale signals.",
      priority: 10
    });
  }

  const failed = openPrs.filter((pr) => pr.statusState === "failure").length;
  const stale = openPrs.filter((pr) => pr.reasons.includes("停滞超过 7 天")).length;
  const actionCount = items.filter((item) => item.kind === "action").length;
  const actionSummary = actionCount === 1 ? "1 item needs attention" : `${actionCount} items need attention`;
  const failedSummary = failed === 1 ? "1 PR has failing CI" : `${failed} PRs have failing CI`;
  const staleSummary = stale === 1 ? "1 PR is stale" : `${stale} PRs are stale`;
  const closedSummary =
    closedPrs.length === 1
      ? "1 PR was recently closed without merge"
      : `${closedPrs.length} PRs were recently closed without merge`;
  const summary =
    repos.length === 0
      ? language === "zh"
        ? "还没有 repo 数据。"
        : "No repo data yet."
      : language === "zh"
        ? `已覆盖 ${repos.length} 个 repo、${openPrs.length} 个开放 PR、${mergedPrs.length} 个最近合并 PR；${actionCount} 个需要处理，${failed} 个 CI 失败，${stale} 个停滞，${closedPrs.length} 个最近关闭未合并。`
        : `Covered ${enPlural(repos.length, "repo")}, ${enPlural(openPrs.length, "open PR")}, and ${enPlural(mergedPrs.length, "recently merged PR")}. ${actionSummary}, ${failedSummary}, ${staleSummary}, and ${closedSummary}.`;

  return {
    language,
    runDate,
    title: language === "zh" ? `Javis 每日报告 - ${runDate}` : `Javis Daily Report - ${runDate}`,
    summary,
    items: items.sort((a, b) => b.priority - a.priority)
  };
}
