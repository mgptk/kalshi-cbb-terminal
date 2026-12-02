// Runs the Worker code under Node with an in-memory KV, serving the built app
// from ./dist. Handy where `wrangler dev` can't reach the network (e.g. behind
// an HTTPS proxy: run with NODE_USE_ENV_PROXY=1).
//
//   npm run build && node --experimental-strip-types test/devserver.ts
import { createServer } from "node:http";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import worker from "../worker/index.ts";

const PORT = Number(process.env.PORT ?? 8788);
const DIST = new URL("../dist/", import.meta.url).pathname;
const KV_FILE = process.env.KV_FILE ?? "";

const store = new Map<string, string>(KV_FILE && existsSync(KV_FILE) ? Object.entries(JSON.parse(readFileSync(KV_FILE, "utf8"))) : []);
const persist = () => KV_FILE && writeFileSync(KV_FILE, JSON.stringify(Object.fromEntries(store)));
const KV = {
  async get(key: string, type?: string) {
    const v = store.get(key);
    if (v === undefined) return null;
    return type === "json" ? JSON.parse(v) : v;
  },
  async put(key: string, value: string) {
    store.set(key, value);
    persist();
  },
  async delete(key: string) {
    store.delete(key);
    persist();
  },
};

const env: any = {
  KV,
  ASSETS: null,
  KALSHI_ENV: process.env.KALSHI_ENV ?? "demo",
  KALSHI_KEY_ID: process.env.KALSHI_KEY_ID,
  KALSHI_PRIVATE_KEY: process.env.KALSHI_PRIVATE_KEY,
  MAX_ORDER_DOLLARS: "100",
  ACCESS_TEAM_DOMAIN: "",
  ACCESS_AUD: "",
  DEV_ALLOW_NO_ACCESS: process.env.DEV_ALLOW_NO_ACCESS ?? "true",
};
const ctx: any = { waitUntil: (p: Promise<unknown>) => p.catch((e) => console.error("waitUntil", e)), passThroughOnException() {} };

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `localhost:${PORT}`}`);
  if (url.pathname.startsWith("/api/")) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r: Response = await worker.fetch(
      new Request(url, { method: req.method, headers: req.headers as any, body: body && req.method !== "GET" ? body : undefined }) as any,
      env,
      ctx,
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let file = join(DIST, url.pathname === "/" ? "index.html" : url.pathname);
  if (!existsSync(file) || !extname(file)) file = join(DIST, "index.html");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}).listen(PORT, () => console.log(`dev server on http://localhost:${PORT}`));

if (process.env.RUN_CRON !== "0") {
  // Prime rankings, results and prices like the cron triggers would.
  (async () => {
    try {
      await worker.scheduled({ cron: "0 11 * * *" } as any, env, ctx);
      await worker.scheduled({ cron: "*/5 * * * *" } as any, env, ctx);
    } catch (e) {
      console.error(e);
    }
  })();
}
