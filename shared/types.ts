// Shapes shared by the Worker API and the web app.

export interface BoardTeam {
  espnId: string | null;
  name: string;
  abbr: string;
  logo?: string;
  record?: string;
  score: number | null;
  winner?: boolean;
  market: {
    ticker: string;
    yesAsk: number | null; // cents
    yesBid: number | null;
    last: number | null;
    status: string;
    result: string;
  } | null;
  open: number | null; // cents, first trade
  close: number | null; // cents, last trade before tip
  ranks: { kp?: number; tv?: number; bpi?: number; comp?: number };
  bestWin?: { name: string; comp: number | null } | null;
  worstLoss?: { name: string; comp: number | null } | null;
  stats?: { reb?: number; fgPct?: number; fg3Pct?: number; fg3m?: number; fg3a?: number };
}

export interface BoardGame {
  eventTicker: string;
  espnId: string | null;
  tip: string | null; // ISO
  state: "pre" | "in" | "post";
  detail: string; // "9:38 - 2nd", "Final"
  clock: string;
  period: number;
  volume: number; // contracts, both markets
  teams: [BoardTeam, BoardTeam]; // [away, home]
}

export interface Board {
  date: string; // YYYYMMDD (ET)
  updated: string;
  games: BoardGame[];
  ranks: {
    updated: string | null;
    sources: Record<string, { updated: string; via: string; count: number; error?: string }>;
  };
  kalshiEnv: string;
  tradingEnabled: boolean;
  tradingDisabledReason?: string;
  maxOrderDollars: number;
  /** Event tickers on the watchlist. */
  watchlist: string[];
}

export interface LiveTeam {
  id: string;
  reb?: number;
  oreb?: number;
  fouls?: number;
  fg?: string;
  fgPct?: number;
  fg3?: string;
  fg3Pct?: number;
  ft?: string;
  ftPct?: number;
  to?: number;
  halfFouls: number;
  bonus: "none" | "bonus" | "double";
}

export interface LiveGame {
  id: string;
  teams: LiveTeam[];
  run: { points: Record<string, number>; windowSec: number } | null;
  box?: {
    labels: string[];
    teams: { id: string; players: { name: string; pos?: string; starter: boolean; stats: string[] }[]; totals: string[] }[];
  };
}

export interface ChartData {
  eventTicker: string;
  tip: string | null;
  /** Per market ticker: [unix seconds, cents] points (last trade). */
  series: Record<string, [number, number][]>;
  open: Record<string, number | null>;
  close: Record<string, number | null>;
}

export interface PortfolioData {
  env: string;
  cash: number;
  positionsValue: number;
  total: number;
  restingOrders: {
    orderId: string;
    ticker: string;
    side: "yes" | "no";
    priceCents: number;
    remaining: number;
    filled: number;
    createdTime: string;
  }[];
  /** Non-zero holdings in today's-series markets; contracts are signed (+YES / -NO). */
  positions: { ticker: string; contracts: number; avgPriceCents: number | null }[];
}
