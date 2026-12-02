import { addDays, cached, type Env, etDateKey, fetchJson } from "./util.ts";
import { buildTeamIndex, type EspnTeam, resolveTeam, type TeamIndex } from "./teams.ts";
import { fetchTeams, parseScoreboard } from "./espn.ts";

// ---- Team list ----------------------------------------------------------------

export async function getTeams(env: Env, force = false): Promise<EspnTeam[]> {
  if (!force) {
    const stored = await env.KV.get<{ updated: string; teams: EspnTeam[] }>("teams:v1", "json");
    if (stored?.teams?.length) return stored.teams;
  }
  const teams = await fetchTeams();
  if (teams.length > 300) await env.KV.put("teams:v1", JSON.stringify({ updated: new Date().toISOString(), teams }));
  return teams;
}

export function getTeamIndex(env: Env): Promise<TeamIndex> {
  return cached("teamindex", 6 * 3600_000, async () => buildTeamIndex(await getTeams(env)));
}

// ---- Rank sources -------------------------------------------------------------

export type SourceKey = "kp" | "tv" | "bpi";

export interface SourceRanks {
  updated: string;
  via: string;
  ranks: Record<string, number>; // espn id -> rank
  unmatched?: string[];
}

export interface TeamRanks {
  kp?: number;
  tv?: number;
  bpi?: number;
  avg?: number;
  comp?: number;
}

export interface RanksDoc {
  updated: string;
  sources: Partial<Record<SourceKey, { updated: string; via: string; count: number; error?: string }>>;
  teams: Record<string, TeamRanks>;
}

/** Barttorvik season year: the season ending in spring. Dec 2026 -> 2027. */
export function seasonYear(d = new Date()): number {
  return d.getUTCMonth() >= 6 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
}

export function parseTorvik(rows: any[], idx: TeamIndex): SourceRanks {
  const ranks: Record<string, number> = {};
  const unmatched: string[] = [];
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const id = resolveTeam(idx, String(r[1]));
    if (id) ranks[id] = Number(r[0]);
    else unmatched.push(String(r[1]));
  }
  return { updated: new Date().toISOString(), via: "barttorvik.com", ranks, unmatched };
}

export async function fetchTorvik(idx: TeamIndex): Promise<SourceRanks> {
  const rows = await fetchJson<any[]>(`https://barttorvik.com/${seasonYear()}_team_results.json`);
  return parseTorvik(rows, idx);
}

export function parseBpi(d: any): SourceRanks {
  const names: string[] = d.categories?.find((c: any) => c.name === "bpi")?.names ?? [];
  const rankAt = Math.max(0, names.indexOf("bpirank"));
  const ranks: Record<string, number> = {};
  for (const t of d.teams ?? []) {
    const cat = t.categories?.find((c: any) => c.name === "bpi");
    const v = cat?.values?.[rankAt];
    if (t.team?.id && typeof v === "number") ranks[String(t.team.id)] = v;
  }
  // Use fetch time (not ESPN's lastUpdated) so staleness checks reflect when we last loaded it.
  return { updated: new Date().toISOString(), via: "ESPN BPI", ranks };
}

// ESPN serves the same BPI feed from two hosts. site.api.espn.com is the one the
// scoreboard already uses successfully, so try it first.
const BPI_HOSTS = ["site.api.espn.com", "site.web.api.espn.com"];
const BPI_PATH = "/apis/fitt/v3/sports/basketball/mens-college-basketball/powerindex?region=us&lang=en&limit=500";

export async function fetchBpi(): Promise<SourceRanks> {
  const errors: string[] = [];
  for (const host of BPI_HOSTS) {
    try {
      // ~2 MB response: allow more time than the default.
      const parsed = parseBpi(await fetchJson(`https://${host}${BPI_PATH}`, undefined, 25000));
      const n = Object.keys(parsed.ranks).length;
      if (n > 300) return parsed;
      errors.push(`${host}: only ${n} teams`);
    } catch (e: any) {
      errors.push(`${host}: ${e?.message ?? e}`);
    }
  }
  throw new Error(errors.join(" | "));
}

/** Parse the KenPom ratings table from its HTML (if it was reachable). */
export function parseKenpomHtml(html: string, idx: TeamIndex): SourceRanks | null {
  const re = /<td class="hard_left">(\d+)<\/td>\s*<td class="next_left"><a [^>]*>([^<]+)<\/a>/g;
  const ranks: Record<string, number> = {};
  const unmatched: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const name = m[2].replace(/&amp;/g, "&").replace(/&#39;/g, "'").trim();
    const id = resolveTeam(idx, name);
    if (id) ranks[id] = Number(m[1]);
    else unmatched.push(name);
  }
  if (Object.keys(ranks).length < 300) return null;
  return { updated: new Date().toISOString(), via: "kenpom.com", ranks, unmatched };
}

/**
 * Parse KenPom rankings text copied from the site (select the table, copy, paste).
 * Each team row starts "<rank> <team name> [seed] <conf> <W-L> ...".
 */
export function parseKenpomPaste(text: string, idx: TeamIndex): SourceRanks {
  const ranks: Record<string, number> = {};
  const unmatched: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, " ").replace(/\s+/g, " ").trim();
    const m = line.match(/^(\d{1,3}) (.+?) (\d{1,2}-\d{1,2})(?: |$)/);
    if (!m) continue;
    const rank = Number(m[1]);
    const words = m[2].split(" ");
    // Drop the conference (last word) and an optional tournament seed before it.
    let id: string | null = null;
    for (let cut = 1; cut <= Math.min(3, words.length - 1) && !id; cut++) {
      const name = words
        .slice(0, words.length - cut)
        .join(" ")
        .replace(/\s\d{1,2}$/, "");
      id = resolveTeam(idx, name);
    }
    if (!id) id = resolveTeam(idx, m[2]);
    if (id) {
      if (!(id in ranks)) ranks[id] = rank;
    } else unmatched.push(m[2]);
  }
  return { updated: new Date().toISOString(), via: "pasted", ranks, unmatched };
}

export async function tryFetchKenpom(idx: TeamIndex): Promise<SourceRanks | null> {
  try {
    const res = await fetch("https://kenpom.com/", { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    return parseKenpomHtml(await res.text(), idx);
  } catch {
    return null;
  }
}

/** Average the available ranks, then rank the averages (ties share a rank). */
export function composite(sources: Partial<Record<SourceKey, SourceRanks>>): Record<string, TeamRanks> {
  const teams: Record<string, TeamRanks> = {};
  for (const key of ["kp", "tv", "bpi"] as SourceKey[]) {
    const s = sources[key];
    if (!s) continue;
    for (const [id, r] of Object.entries(s.ranks)) (teams[id] ??= {})[key] = r;
  }
  for (const t of Object.values(teams)) {
    const vals = [t.kp, t.tv, t.bpi].filter((v): v is number => typeof v === "number");
    if (vals.length) t.avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  }
  const sorted = Object.entries(teams)
    .filter(([, t]) => t.avg !== undefined)
    .sort((a, b) => a[1].avg! - b[1].avg!);
  let prevAvg = -1;
  let prevRank = 0;
  sorted.forEach(([, t], i) => {
    t.comp = t.avg === prevAvg ? prevRank : i + 1;
    prevAvg = t.avg!;
    prevRank = t.comp;
  });
  return teams;
}

/** Refresh all rank sources and rebuild the composite. Failed sources keep their last good data. */
export async function refreshRanks(env: Env, opts: { kenpom?: boolean } = {}): Promise<RanksDoc> {
  const idx = await getTeamIndex(env);
  const prev = await env.KV.get<Record<SourceKey, SourceRanks>>("ranksrc:v1", "json");
  const src: Partial<Record<SourceKey, SourceRanks>> = { ...(prev ?? {}) };
  const errors: Partial<Record<SourceKey, string>> = {};

  const [tv, bpi, kp] = await Promise.allSettled([
    fetchTorvik(idx),
    fetchBpi(),
    opts.kenpom === false ? Promise.resolve(null) : tryFetchKenpom(idx),
  ]);
  if (tv.status === "fulfilled" && Object.keys(tv.value.ranks).length > 300) src.tv = tv.value;
  else errors.tv = tv.status === "rejected" ? String(tv.reason?.message ?? tv.reason) : "too few teams";
  if (bpi.status === "fulfilled" && Object.keys(bpi.value.ranks).length > 300) src.bpi = bpi.value;
  else errors.bpi = bpi.status === "rejected" ? String(bpi.reason?.message ?? bpi.reason) : "too few teams";
  if (errors.tv) console.error("Torvik refresh failed:", errors.tv);
  if (errors.bpi) console.error("BPI refresh failed:", errors.bpi);
  if (kp.status === "fulfilled" && kp.value) src.kp = kp.value;
  else errors.kp = "kenpom.com blocked automated access; paste the table in Settings";

  await env.KV.put("ranksrc:v1", JSON.stringify(src));
  return saveComposite(env, src, errors);
}

export async function saveComposite(
  env: Env,
  src: Partial<Record<SourceKey, SourceRanks>>,
  errors: Partial<Record<SourceKey, string>> = {},
): Promise<RanksDoc> {
  const doc: RanksDoc = { updated: new Date().toISOString(), sources: {}, teams: composite(src) };
  for (const k of ["kp", "tv", "bpi"] as SourceKey[]) {
    const s = src[k];
    if (s) doc.sources[k] = { updated: s.updated, via: s.via, count: Object.keys(s.ranks).length, error: errors[k] };
    else if (errors[k]) doc.sources[k] = { updated: "", via: "", count: 0, error: errors[k] };
  }
  await env.KV.put("ranks:v1", JSON.stringify(doc));
  return doc;
}

export async function importKenpom(env: Env, text: string) {
  const idx = await getTeamIndex(env);
  const kp = parseKenpomPaste(text, idx);
  const n = Object.keys(kp.ranks).length;
  if (n < 50) return { ok: false, matched: n, unmatched: kp.unmatched?.slice(0, 20) ?? [] };
  const prev = (await env.KV.get<Record<SourceKey, SourceRanks>>("ranksrc:v1", "json")) ?? {};
  const src = { ...prev, kp };
  await env.KV.put("ranksrc:v1", JSON.stringify(src));
  await saveComposite(env, src);
  return { ok: true, matched: n, unmatched: kp.unmatched?.slice(0, 20) ?? [] };
}

/**
 * Retry rankings when a source is missing or more than a day old, at most once
 * every 15 minutes, instead of waiting for the next daily refresh.
 */
export async function retryMissingRanks(env: Env): Promise<boolean> {
  const doc = await env.KV.get<RanksDoc>("ranks:v1", "json");
  const dayAgo = Date.now() - 26 * 3600_000;
  const needs =
    !doc ||
    (["tv", "bpi"] as SourceKey[]).some((k) => {
      const s = doc.sources[k];
      return !s || !s.count || !s.updated || Date.parse(s.updated) < dayAgo;
    });
  if (!needs) return false;
  const last = Number((await env.KV.get("ranks:lastRetry")) ?? 0);
  if (Date.now() - last < 15 * 60_000) return false;
  await env.KV.put("ranks:lastRetry", String(Date.now()));
  await refreshRanks(env, { kenpom: false });
  return true;
}

export async function getRanks(env: Env): Promise<RanksDoc | null> {
  return cached("ranks", 60_000, async () => {
    const doc = await env.KV.get<RanksDoc>("ranks:v1", "json");
    return doc ?? null;
  });
}

// ---- Season results (for best win / worst loss) --------------------------------

/** [winnerId, loserId] pairs for final games on a date. */
type Result = [string, string];

export const SEASON_START = (year = seasonYear()) => `${year - 1}1101`;

/** Fetch and store final results for up to `maxDates` missing dates before today. */
export async function backfillResults(env: Env, maxDates = 12): Promise<number> {
  const today = etDateKey();
  const done = new Set((await env.KV.get<string[]>("results:dates", "json")) ?? []);
  const todo: string[] = [];
  for (let d = SEASON_START(); d < today; d = addDays(d, 1)) if (!done.has(d)) todo.push(d);
  const batch = todo.slice(-maxDates); // newest first matters most
  const all = (await env.KV.get<Record<string, Result[]>>("results:v1", "json")) ?? {};
  for (const d of batch) {
    const games = parseScoreboard(
      await fetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=500&dates=${d}`,
      ),
    );
    all[d] = finals(games);
    // Only mark a date complete once no game on it is still pending.
    if (!games.some((g) => g.state !== "post")) done.add(d);
  }
  if (batch.length) {
    await env.KV.put("results:v1", JSON.stringify(all));
    await env.KV.put("results:dates", JSON.stringify([...done].sort()));
  }
  return todo.length - batch.length;
}

export function finals(games: ReturnType<typeof parseScoreboard>): Result[] {
  const out: Result[] = [];
  for (const g of games) {
    if (g.state !== "post") continue;
    const [a, h] = g.teams;
    if (a.score === null || h.score === null || a.score === h.score) continue;
    out.push(a.score > h.score ? [a.id, h.id] : [h.id, a.id]);
  }
  return out;
}

export function getResults(env: Env): Promise<Record<string, Result[]>> {
  return cached("results", 5 * 60_000, async () => (await env.KV.get<Record<string, Result[]>>("results:v1", "json")) ?? {});
}

export interface Resume {
  bestWin?: { oppId: string; comp: number | null; name?: string };
  worstLoss?: { oppId: string; comp: number | null; name?: string };
}

/**
 * Best win: beaten opponent with the best (lowest) composite rank.
 * Worst loss: opponent lost to with the worst (highest) composite rank; a non-D1
 * opponent (no rank) counts as the worst possible loss.
 */
export function resumeFor(
  teamId: string,
  results: Result[],
  ranks: Record<string, TeamRanks>,
  isD1: (id: string) => boolean,
): Resume {
  let best: Resume["bestWin"];
  let worst: Resume["worstLoss"];
  for (const [w, l] of results) {
    if (w === teamId) {
      const c = ranks[l]?.comp ?? null;
      if (c !== null && (!best || best.comp === null || c < best.comp)) best = { oppId: l, comp: c };
    } else if (l === teamId) {
      const c = isD1(w) ? (ranks[w]?.comp ?? null) : null;
      const worse = !worst || (worst.comp !== null && (c === null || c > worst.comp));
      if (worse) worst = { oppId: w, comp: c };
    }
  }
  return { bestWin: best, worstLoss: worst };
}
