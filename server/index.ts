import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  getLatestReport,
  getPullRequests,
  getRepositories,
  getRepositoryById,
  getSubscriptionById,
  getSubscriptions,
  saveReport,
  updateRepositoryInterest
} from "./db.js";
import { buildDailyReport } from "./report.js";
import {
  fetchRepository,
  getGhHealth,
  scanTarget,
  subscribeTarget,
  syncAllSubscriptions,
  syncRepository,
  syncSubscriptionById,
  syncTrackedRepositories
} from "./gh.js";
import type { Language, SyncMode } from "../shared/types.js";

const app = express();
const port = Number(process.env.PORT ?? 8787);
const distPath = resolve(process.cwd(), "dist");
const indexPath = join(distPath, "index.html");

app.use(cors());
app.use(express.json({ limit: "1mb" }));

function languageFromRequest(req: Request): Language {
  return req.query.lang === "en" || req.body?.language === "en" ? "en" : "zh";
}

function syncModeFromRequest(req: Request, fallback: SyncMode = "fast"): SyncMode {
  return req.query.mode === "full" || req.body?.syncMode === "full" ? "full" : fallback;
}

function asyncRoute<TRequest extends Request = Request>(
  handler: (req: TRequest, res: Response) => Promise<void>
) {
  return (req: TRequest, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

app.get(
  "/api/health",
  asyncRoute(async (_req, res) => {
    res.json(await getGhHealth());
  })
);

app.get("/api/repositories", (_req, res) => {
  res.json(getRepositories());
});

app.patch("/api/repositories/:id", (req, res) => {
  const repo = updateRepositoryInterest(Number(req.params.id), Boolean(req.body?.isInterested));
  if (!repo) {
    res.status(404).json({ error: "repository not found" });
    return;
  }

  res.json(repo);
});

app.get("/api/subscriptions", (_req, res) => {
  res.json(getSubscriptions());
});

app.post(
  "/api/repositories",
  asyncRoute(async (req, res) => {
    const fullName = String(req.body?.fullName ?? "").trim();
    const groupName = String(req.body?.groupName ?? "Inbox").trim() || "Inbox";

    if (!fullName) {
      res.status(400).json({ error: "fullName is required" });
      return;
    }

    const repo = await fetchRepository(fullName, groupName);
    res.status(201).json(repo);
  })
);

app.post(
  "/api/sources/scan",
  asyncRoute(async (req, res) => {
    const target = String(req.body?.target ?? "").trim();
    const groupName = String(req.body?.groupName ?? "Inbox").trim() || "Inbox";

    if (!target) {
      res.status(400).json({ error: "target is required" });
      return;
    }

    res.status(201).json(await scanTarget(target, groupName, syncModeFromRequest(req, "full")));
  })
);

app.post(
  "/api/subscriptions",
  asyncRoute(async (req, res) => {
    const target = String(req.body?.target ?? "").trim();
    const groupName = String(req.body?.groupName ?? "Inbox").trim() || "Inbox";

    if (!target) {
      res.status(400).json({ error: "target is required" });
      return;
    }

    res.status(201).json(await subscribeTarget(target, groupName));
  })
);

app.post(
  "/api/subscriptions/:id/sync",
  asyncRoute(async (req, res) => {
    const subscription = getSubscriptionById(Number(req.params.id));
    if (!subscription) {
      res.status(404).json({ error: "subscription not found" });
      return;
    }

    res.json(await syncSubscriptionById(subscription.id, syncModeFromRequest(req)));
  })
);

app.post(
  "/api/repositories/:id/sync",
  asyncRoute(async (req, res) => {
    const repo = getRepositoryById(Number(req.params.id));
    if (!repo) {
      res.status(404).json({ error: "repository not found" });
      return;
    }

    res.json(await syncRepository(repo.fullName, syncModeFromRequest(req)));
  })
);

app.post(
  "/api/sync",
  asyncRoute(async (req, res) => {
    const subscriptions = getSubscriptions().filter((subscription) => subscription.enabled);
    const syncMode = syncModeFromRequest(req);
    res.json(
      subscriptions.length > 0 ? await syncAllSubscriptions(syncMode) : await syncTrackedRepositories(syncMode)
    );
  })
);

app.get("/api/pull-requests", (_req, res) => {
  res.json(getPullRequests());
});

app.get("/api/reports/latest", (_req, res) => {
  res.json(getLatestReport(languageFromRequest(_req)) ?? null);
});

app.post("/api/reports/daily", (req, res) => {
  const interestedRepos = getRepositories().filter((repo) => repo.isInterested);
  const interestedNames = new Set(interestedRepos.map((repo) => repo.fullName));
  const report = buildDailyReport(
    interestedRepos,
    getPullRequests().filter((pr) => interestedNames.has(pr.repoFullName)),
    languageFromRequest(req)
  );
  res.status(201).json(saveReport(report));
});

if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api") && existsSync(indexPath)) {
      res.sendFile(indexPath);
      return;
    }
    next();
  });
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = error instanceof Error ? error.message : "Unknown server error";
  res.status(500).json({
    error: "Javis request failed",
    details: message
  });
});

app.listen(port, "127.0.0.1", () => {
  console.log(`Javis server listening on http://127.0.0.1:${port}`);
});
