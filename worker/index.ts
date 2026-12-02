import { accessConfigured, requireAccess, tradingStatus } from "./access.ts";
import { buildBoard, pxTargets, todaysEvents } from "./board.ts";
import { summary } from "./espn.ts";
import { cancelOrder, getPortfolio, placeOrder } from "./kalshi.ts";
import { chart, updatePx } from "./prices.ts";
import { backfillResults, getRanks, getTeams, importKenpom, refreshRanks, retryMissingRanks } from "./ranks.ts";
import { clearCached, type Env, etDateKey, HttpError, json } from "./util.ts";
import { setWatched } from "./watchlist.ts";

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  // With Access configured, every API call must carry a valid Access token.
  if (accessConfigured(env)) await requireAccess(req, env);

  // Block cross-site writes.
  if (method !== "GET" && method !== "HEAD") {
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) throw new HttpError(403, "Cross-origin request blocked");
  }

  if (method === "GET" && path === "/api/board") {
    const board = await buildBoard(env);
    // First run after deploy: kick off rankings/results in the background.
    if (!board.ranks.updated) ctx.waitUntil(initialLoad(env));
    return json(board);
  }

  if (method === "GET" && path === "/api/live") {
    const ids = (url.searchParams.get("ids") ?? "").split(",").filter((x) => /^\d+$/.test(x)).slice(0, 40);
    const settled = await Promise.allSettled(ids.map((id) => summary(id, false)));
    return json({ games: settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])) });
  }

  let m: RegExpMatchArray | null;
  if (method === "GET" && (m = path.match(/^\/api\/box\/(\d+)$/))) {
    return json(await summary(m[1], true));
  }

  if (method === "GET" && (m = path.match(/^\/api\/chart\/([A-Z0-9-]+)$/))) {
    const dateKey = etDateKey();
    const { events } = await todaysEvents(env, dateKey);
    const target = pxTargets(events).get(m[1]);
    if (!target) throw new HttpError(404, "Game not found");
    return json(await chart(env, m[1], target, dateKey));
  }

  if (method === "GET" && path === "/api/portfolio") {
    await requireTrading(req, env);
    return json(await getPortfolio(env));
  }

  if (method === "POST" && path === "/api/order") {
    await requireTrading(req, env);
    const body = (await req.json()) as { ticker: string; priceCents: number; dollars: number; tif: "gtc" | "ioc" };
    const result = await placeOrder(env, {
      ticker: String(body.ticker ?? ""),
      priceCents: Number(body.priceCents),
      dollars: Number(body.dollars),
      tif: body.tif === "ioc" ? "ioc" : "gtc",
    });
    clearCached("kalshi:portfolio:");
    return json(result);
  }

  if (method === "DELETE" && (m = path.match(/^\/api\/order\/([A-Za-z0-9-]+)$/))) {
    await requireTrading(req, env);
    const res = await cancelOrder(env, m[1], url.searchParams.get("ticker") ?? "");
    clearCached("kalshi:portfolio:");
    return json(res);
  }

  if (method === "POST" && path === "/api/watchlist") {
    await requireAccess(req, env);
    const body = (await req.json()) as { eventTicker?: string; on?: boolean };
    const t = String(body.eventTicker ?? "");
    if (!/^KXNCAAMBGAME-[A-Z0-9]+$/.test(t)) throw new HttpError(400, "Not a game");
    return json({ watchlist: await setWatched(env, t, !!body.on) });
  }

  if (method === "POST" && path === "/api/kenpom") {
    await requireAccess(req, env);
    const text = await req.text();
    if (text.length > 500_000) throw new HttpError(413, "Too much text");
    const res = await importKenpom(env, text);
    clearCached("ranks");
    return json(res, res.ok ? 200 : 400);
  }

  if (method === "POST" && path === "/api/refresh") {
    await requireAccess(req, env);
    const doc = await refreshRanks(env);
    const left = await backfillResults(env, 8);
    clearCached("ranks");
    clearCached("results");
    return json({ sources: doc.sources, resultDatesRemaining: left });
  }

  if (method === "GET" && path === "/api/ranks") {
    return json(await getRanks(env));
  }

  throw new HttpError(404, "Not found");
}

async function requireTrading(req: Request, env: Env) {
  await requireAccess(req, env);
  const ts = tradingStatus(env);
  if (!ts.enabled) throw new HttpError(503, ts.reason ?? "Trading disabled", "trading_disabled");
}

let initialLoadRunning = false;
async function initialLoad(env: Env) {
  if (initialLoadRunning) return;
  initialLoadRunning = true;
  try {
    await getTeams(env);
    await refreshRanks(env);
    clearCached("ranks");
  } finally {
    initialLoadRunning = false;
  }
}

async function every5min(env: Env) {
  // Each step runs on its own so one failure (e.g. a Kalshi rate limit) doesn't skip the rest.
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      console.error(`5-min job: ${name} failed`, e);
    }
  };
  const dateKey = etDateKey();
  await step("prices", async () => {
    const { events } = await todaysEvents(env, dateKey);
    await updatePx(env, dateKey, [...pxTargets(events).values()]);
  });
  // Keep filling in season results until the backfill is complete.
  await step("results", () => backfillResults(env, 4));
  // Retry Torvik/BPI if either is missing or stale.
  await step("ranks", () => retryMissingRanks(env));
}

async function daily(env: Env) {
  await getTeams(env, true);
  await refreshRanks(env);
  await backfillResults(env, 6);
}

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      return await route(req, env, ctx);
    } catch (e: any) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) console.error(e);
      return json({ error: e?.message ?? String(e), code: e?.code }, status);
    }
  },

  async scheduled(event, env, ctx) {
    const job = event.cron === "0 11 * * *" ? daily(env) : every5min(env);
    ctx.waitUntil(job.catch((e) => console.error(`cron ${event.cron} failed`, e)));
  },
} satisfies ExportedHandler<Env>;
