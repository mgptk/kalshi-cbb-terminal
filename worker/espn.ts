import { cached, fetchJson } from "./util.ts";
import type { EspnTeam } from "./teams.ts";

const SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball";

// NCAA men's: 1-and-1 from the opponent's 7th team foul of a half, double bonus from the 10th.
// Second-half fouls carry into overtime.
export const BONUS_AT = 7;
export const DOUBLE_BONUS_AT = 10;

export interface GameTeam {
  id: string;
  homeAway: "home" | "away";
  name: string; // location, e.g. "North Carolina"
  short: string; // "UNC"
  abbr: string;
  logo?: string;
  record?: string;
  score: number | null;
  winner?: boolean;
  /** From the scoreboard, available during/after games. */
  stats?: { reb?: number; fgPct?: number; fg3Pct?: number; fg3m?: number; fg3a?: number };
}

export interface Game {
  id: string;
  date: string; // ISO tip time
  state: "pre" | "in" | "post";
  detail: string; // "9:38 - 1st Half", "Final", "7:00 PM ET"
  clock: string;
  period: number;
  neutral: boolean;
  teams: GameTeam[]; // [away, home]
}

const pct = (s: string | undefined) => (s === undefined || s === "" ? undefined : Number(s));

export function parseScoreboard(d: any): Game[] {
  const games: Game[] = [];
  for (const e of d?.events ?? []) {
    const c = e.competitions?.[0];
    if (!c) continue;
    const st = c.status ?? e.status;
    const teams: GameTeam[] = (c.competitors ?? []).map((t: any) => {
      const stat = (n: string) => t.statistics?.find((s: any) => s.name === n)?.displayValue;
      const has = Array.isArray(t.statistics) && t.statistics.length > 0;
      return {
        id: String(t.team?.id ?? t.id),
        homeAway: t.homeAway,
        name: t.team?.location ?? t.team?.displayName ?? "",
        short: t.team?.shortDisplayName ?? t.team?.abbreviation ?? "",
        abbr: t.team?.abbreviation ?? "",
        logo: t.team?.logo,
        record: t.records?.find((r: any) => r.type === "total")?.summary,
        score: t.score === undefined || t.score === "" ? null : Number(t.score),
        winner: t.winner,
        stats: has
          ? {
              reb: pct(stat("rebounds")),
              fgPct: pct(stat("fieldGoalPct")),
              fg3m: pct(stat("threePointFieldGoalsMade")),
              fg3a: pct(stat("threePointFieldGoalsAttempted")),
              fg3Pct: pct(stat("threePointFieldGoalPct")),
            }
          : undefined,
      } as GameTeam;
    });
    teams.sort((a, b) => (a.homeAway === "away" ? -1 : 1) - (b.homeAway === "away" ? -1 : 1));
    if (teams.length !== 2) continue;
    games.push({
      id: String(e.id),
      date: c.date ?? e.date,
      state: st?.type?.state ?? "pre",
      detail: st?.type?.shortDetail ?? st?.type?.detail ?? "",
      clock: st?.displayClock ?? "",
      period: st?.period ?? 0,
      neutral: !!c.neutralSite,
      teams,
    });
  }
  return games;
}

export function scoreboard(dateKey: string, ttlMs = 8000): Promise<Game[]> {
  return cached(`espn:sb:${dateKey}`, ttlMs, async () =>
    parseScoreboard(await fetchJson(`${SITE}/scoreboard?groups=50&limit=500&dates=${dateKey}`)),
  );
}

export async function fetchTeams(): Promise<EspnTeam[]> {
  const d = await fetchJson(`${SITE}/teams?groups=50&limit=500`);
  return (d.sports?.[0]?.leagues?.[0]?.teams ?? []).map((x: any) => ({
    id: String(x.team.id),
    location: x.team.location,
    displayName: x.team.displayName,
    shortDisplayName: x.team.shortDisplayName,
    abbreviation: x.team.abbreviation,
    name: x.team.name,
    logo: x.team.logos?.[0]?.href,
  }));
}

// ---- Game summary: fouls, bonus, run, box score -------------------------------

export interface TeamLive {
  id: string;
  reb?: number;
  oreb?: number;
  fouls?: number;
  fg?: string; // "8-17"
  fgPct?: number;
  fg3?: string;
  fg3Pct?: number;
  ft?: string;
  ftPct?: number;
  to?: number;
  /** Fouls committed by this team in the current half (2nd half carries into OT). */
  halfFouls: number;
  /** Bonus status for this team's free throws (based on the opponent's fouls). */
  bonus: "none" | "bonus" | "double";
}

export interface Run {
  /** Points scored by each team (by team id) in the last `windowSec` of game time. */
  points: Record<string, number>;
  windowSec: number;
}

export interface BoxPlayer {
  name: string;
  pos?: string;
  starter: boolean;
  stats: string[]; // aligned with BoxScore.labels
}

export interface BoxScore {
  labels: string[];
  teams: { id: string; players: BoxPlayer[]; totals: string[] }[];
}

export interface Live {
  id: string;
  teams: TeamLive[];
  run: Run | null;
  box?: BoxScore;
}

const PERIOD_SEC = 1200;
const OT_SEC = 300;

function clockToSec(display: string | undefined): number | null {
  if (!display) return null;
  const m = display.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const s = Number(display);
  return Number.isFinite(s) ? s : null;
}

/** Seconds of game time elapsed at (period, clock remaining). */
export function elapsedSec(period: number, remaining: number): number {
  if (period <= 2) return (period - 1) * PERIOD_SEC + (PERIOD_SEC - remaining);
  return 2 * PERIOD_SEC + (period - 3) * OT_SEC + (OT_SEC - remaining);
}

interface PlayLite {
  period: number;
  clock: number | null;
  type: string;
  teamId?: string;
  home: number;
  away: number;
}

function toPlays(raw: any[]): PlayLite[] {
  return raw.map((p) => ({
    period: p.period?.number ?? 0,
    clock: clockToSec(p.clock?.displayValue),
    type: String(p.type?.text ?? ""),
    teamId: p.team?.id ? String(p.team.id) : undefined,
    home: Number(p.homeScore ?? 0),
    away: Number(p.awayScore ?? 0),
  }));
}

const isFoul = (type: string) => /foul/i.test(type) && !/foul shot/i.test(type);

/** Team fouls in the current half (counting 2nd half + OT together). */
export function halfFouls(plays: PlayLite[], period: number, teamIds: string[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(teamIds.map((t) => [t, 0]));
  const inWindow = (p: number) => (period <= 1 ? p === 1 : p >= 2);
  for (const p of plays) {
    if (!inWindow(p.period) || !p.teamId || !isFoul(p.type)) continue;
    if (p.teamId in out) out[p.teamId]++;
  }
  return out;
}

/** Score over the last `windowSec` of game time. */
export function scoringRun(
  plays: PlayLite[],
  nowPeriod: number,
  nowClock: number,
  homeId: string,
  awayId: string,
  windowSec = 240,
): Run | null {
  if (!plays.length) return null;
  const now = elapsedSec(nowPeriod, nowClock);
  const cutoff = now - windowSec;
  let base = { home: 0, away: 0 };
  let last = { home: 0, away: 0 };
  for (const p of plays) {
    if (p.clock === null || p.period === 0) continue;
    const t = elapsedSec(p.period, p.clock);
    if (t <= cutoff) base = { home: p.home, away: p.away };
    if (t <= now) last = { home: p.home, away: p.away };
  }
  return {
    points: { [homeId]: Math.max(0, last.home - base.home), [awayId]: Math.max(0, last.away - base.away) },
    windowSec: Math.min(windowSec, Math.max(0, now)),
  };
}

export function parseSummary(d: any, withBox: boolean): Live {
  const comp = d.header?.competitions?.[0];
  const competitors: any[] = comp?.competitors ?? [];
  const home = competitors.find((c) => c.homeAway === "home");
  const away = competitors.find((c) => c.homeAway === "away");
  const homeId = String(home?.id ?? home?.team?.id ?? "");
  const awayId = String(away?.id ?? away?.team?.id ?? "");
  const status = comp?.status;
  const period: number = status?.period ?? 0;
  const clock = clockToSec(status?.displayClock) ?? 0;
  const state = status?.type?.state;

  const plays = toPlays(d.plays ?? []);
  const fouls = halfFouls(plays, period, [homeId, awayId]);

  const teams: TeamLive[] = (d.boxscore?.teams ?? []).map((t: any) => {
    const id = String(t.team?.id);
    const s = (n: string) => t.statistics?.find((x: any) => x.name === n)?.displayValue as string | undefined;
    const n = (v: string | undefined) => (v === undefined || v === "" ? undefined : Number(v));
    const oppId = id === homeId ? awayId : homeId;
    const oppFouls = fouls[oppId] ?? 0;
    return {
      id,
      reb: n(s("totalRebounds")),
      oreb: n(s("offensiveRebounds")),
      fouls: n(s("fouls")),
      fg: s("fieldGoalsMade-fieldGoalsAttempted"),
      fgPct: n(s("fieldGoalPct")),
      fg3: s("threePointFieldGoalsMade-threePointFieldGoalsAttempted"),
      fg3Pct: n(s("threePointFieldGoalPct")),
      ft: s("freeThrowsMade-freeThrowsAttempted"),
      ftPct: n(s("freeThrowPct")),
      to: n(s("totalTurnovers") ?? s("turnovers")),
      halfFouls: fouls[id] ?? 0,
      bonus: state !== "in" ? "none" : oppFouls >= DOUBLE_BONUS_AT ? "double" : oppFouls >= BONUS_AT ? "bonus" : "none",
    } as TeamLive;
  });

  const live: Live = {
    id: String(d.header?.id ?? ""),
    teams,
    run: state === "in" || state === "post" ? scoringRun(plays, period, clock, homeId, awayId) : null,
  };

  if (withBox) {
    const players = d.boxscore?.players ?? [];
    const first = players[0]?.statistics?.[0];
    live.box = {
      labels: first?.labels ?? [],
      teams: players.map((p: any) => {
        const st = p.statistics?.[0] ?? {};
        return {
          id: String(p.team?.id),
          totals: st.totals ?? [],
          players: (st.athletes ?? [])
            .filter((a: any) => Array.isArray(a.stats) && a.stats.length)
            .map((a: any) => ({
              name: a.athlete?.shortName ?? a.athlete?.displayName ?? "",
              pos: a.athlete?.position?.abbreviation,
              starter: !!a.starter,
              stats: a.stats,
            })),
        };
      }),
    };
  }
  return live;
}

export function summary(eventId: string, withBox: boolean, ttlMs = 8000): Promise<Live> {
  return cached(`espn:sum:${eventId}:${withBox ? 1 : 0}`, ttlMs, async () =>
    parseSummary(await fetchJson(`${SITE}/summary?event=${encodeURIComponent(eventId)}`), withBox),
  );
}
