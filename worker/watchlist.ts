import { cached, clearCached, type Env } from "./util.ts";

// Watchlist of games (event tickers), stored in KV so it's shared across devices.
const KEY = "watchlist:v1";
const KEEP_DAYS = 3;

/** Date inside an event ticker, e.g. KXNCAAMBGAME-26DEC01DUKEFLA -> 2026-12-01 (UTC midnight ms). */
function tickerDate(t: string): number | null {
  const m = t.match(/-(\d{2})([A-Z]{3})(\d{2})/);
  if (!m) return null;
  const mon = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].indexOf(m[2]);
  return mon < 0 ? null : Date.UTC(2000 + Number(m[1]), mon, Number(m[3]));
}

export function getWatchlist(env: Env): Promise<string[]> {
  return cached("watchlist", 30_000, async () => (await env.KV.get<string[]>(KEY, "json")) ?? []);
}

export async function setWatched(env: Env, eventTicker: string, on: boolean): Promise<string[]> {
  const current = new Set((await env.KV.get<string[]>(KEY, "json")) ?? []);
  if (on) current.add(eventTicker);
  else current.delete(eventTicker);
  // Drop games older than a few days so the list doesn't grow forever.
  const cutoff = Date.now() - KEEP_DAYS * 86400_000;
  const next = [...current].filter((t) => (tickerDate(t) ?? Date.now()) >= cutoff);
  await env.KV.put(KEY, JSON.stringify(next));
  clearCached("watchlist");
  // Serve our own write immediately (KV reads can lag behind writes).
  cached("watchlist", 60_000, async () => next);
  return next;
}
