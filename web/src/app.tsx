import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Board, BoardGame, BoardTeam, LiveGame, PortfolioData } from "../../shared/types.ts";
import { api } from "./api.ts";
import { FrozenOrder } from "../../shared/order.ts";
import { usd } from "./format.ts";
import { GameCard } from "./components/GameCard.tsx";
import { TradeSheet } from "./components/TradeSheet.tsx";
import { BoxScoreSheet } from "./components/BoxScoreSheet.tsx";
import { SettingsSheet } from "./components/SettingsSheet.tsx";

/** null = no chip selected = all games. */
type Filter = "in" | "pre" | "watch" | "active" | null;

const eventOf = (ticker: string) => ticker.split("-").slice(0, 2).join("-");

const BOARD_MS = 5000;
const LIVE_MS = 8000;
const PORTFOLIO_MS = 10000;

/** setInterval that pauses while the app is in the background and refires on return. */
function usePoll(fn: () => void, ms: number, deps: unknown[] = []) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      stop();
      ref.current();
      t = setInterval(() => ref.current(), ms);
    };
    const stop = () => t && clearInterval(t);
    const onVis = () => (document.visibilityState === "visible" ? start() : stop());
    start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, deps);
}

export function App() {
  const [board, setBoard] = useState<Board | null>(null);
  const [boardErr, setBoardErr] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, LiveGame>>({});
  const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
  const [portfolioErr, setPortfolioErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(null);
  const [trade, setTrade] = useState<{ game: BoardGame; team: BoardTeam } | null>(null);
  const [boxGame, setBoxGame] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);

  const loadBoard = useCallback(() => {
    api
      .board()
      .then((b) => (setBoard(b), setBoardErr(null)))
      .catch((e) => setBoardErr(e.message));
  }, []);
  usePoll(loadBoard, BOARD_MS);

  // Live box stats (fouls, bonus, run) for games in progress — plus finals once.
  const liveIds = useMemo(
    () => (board?.games ?? []).filter((g) => g.espnId && (g.state === "in" || (g.state === "post" && !live[g.espnId!]))).map((g) => g.espnId!),
    [board],
  );
  const liveKey = liveIds.join(",");
  usePoll(
    () => {
      if (!liveIds.length) return;
      const chunks: string[][] = [];
      for (let i = 0; i < liveIds.length; i += 40) chunks.push(liveIds.slice(i, i + 40));
      for (const c of chunks)
        api
          .live(c)
          .then((r) => setLive((prev) => ({ ...prev, ...Object.fromEntries(r.games.map((g) => [g.id, g])) })))
          .catch(() => {});
    },
    LIVE_MS,
    [liveKey],
  );

  const tradingEnabled = !!board?.tradingEnabled;
  const loadPortfolio = useCallback(() => {
    if (!tradingEnabled) return;
    api
      .portfolio()
      .then((p) => (setPortfolio(p), setPortfolioErr(null)))
      .catch((e) => setPortfolioErr(e.message));
  }, [tradingEnabled]);
  usePoll(loadPortfolio, PORTFOLIO_MS, [tradingEnabled]);

  // Watchlist: server copy plus recent local taps (KV reads can lag a write by up to a minute).
  const [watchOverrides, setWatchOverrides] = useState<Record<string, { on: boolean; until: number }>>({});
  const watched = useMemo(() => {
    const s = new Set(board?.watchlist ?? []);
    const now = Date.now();
    for (const [t, o] of Object.entries(watchOverrides)) if (o.until > now) o.on ? s.add(t) : s.delete(t);
    return s;
  }, [board, watchOverrides]);
  const toggleWatch = (g: BoardGame) => {
    const on = !watched.has(g.eventTicker);
    setWatchOverrides((prev) => ({ ...prev, [g.eventTicker]: { on, until: Date.now() + 90_000 } }));
    api.watch(g.eventTicker, on).catch((e) => {
      setWatchOverrides((prev) => ({ ...prev, [g.eventTicker]: { on: !on, until: Date.now() + 90_000 } }));
      alert(`Watchlist update failed: ${e.message}`);
    });
  };

  // Games with a position or a resting order.
  const activeEvents = useMemo(() => {
    const s = new Set<string>();
    for (const p of portfolio?.positions ?? []) s.add(eventOf(p.ticker));
    for (const o of portfolio?.restingOrders ?? []) s.add(eventOf(o.ticker));
    return s;
  }, [portfolio]);

  const counts = useMemo(() => {
    const c = { in: 0, pre: 0, watch: 0, active: 0 };
    for (const g of board?.games ?? []) {
      if (g.state === "in") c.in++;
      if (g.state === "pre") c.pre++;
      if (activeEvents.has(g.eventTicker)) c.active++;
      if (watched.has(g.eventTicker)) c.watch++;
    }
    return c;
  }, [board, activeEvents, watched]);

  // Tip time, then favorite price; live games keep their spot for the session.
  const orderRef = useRef(new FrozenOrder());
  const ordered = useMemo(() => orderRef.current.sort(board?.games ?? []), [board]);
  const games = ordered.filter((g) =>
    filter === null
      ? true
      : filter === "active"
        ? activeEvents.has(g.eventTicker)
        : filter === "watch"
          ? watched.has(g.eventTicker)
          : g.state === filter,
  );
  const positionsByEvent = useMemo(() => {
    const m: Record<string, PortfolioData["positions"]> = {};
    for (const p of portfolio?.positions ?? []) (m[eventOf(p.ticker)] ??= []).push(p);
    return m;
  }, [portfolio]);
  const ordersByEvent = useMemo(() => {
    const m: Record<string, PortfolioData["restingOrders"]> = {};
    for (const o of portfolio?.restingOrders ?? []) (m[eventOf(o.ticker)] ??= []).push(o);
    return m;
  }, [portfolio]);

  // Shade the pinned portfolio bar once it's stuck to the top.
  const pbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pbarRef.current;
    if (!el) return;
    const onScroll = () => {
      const pinAt = parseFloat(getComputedStyle(el).top) || 0;
      el.classList.toggle("stuck", el.getBoundingClientRect().top <= pinAt + 0.5 && window.scrollY > 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [tradingEnabled]);

  const boxBoardGame = boxGame ? board?.games.find((g) => g.eventTicker === boxGame) : null;

  return (
    <div class="app">
      <div class="status-shade" />
      <header class="topbar">
        <div class="topbar-row">
          <div class="brand">
            CBB <span>Terminal</span>
          </div>
          {board && <span class={`env ${board.kalshiEnv === "prod" ? "prod" : ""}`}>{board.kalshiEnv === "prod" ? "LIVE" : "DEMO"}</span>}
          <span class="spacer" />
          <span class="muted" style="font-size:12px">
            {board ? dateLabel(board.date) : ""}
          </span>
          <button class="icon-btn" onClick={() => setSettings(true)} aria-label="Settings">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="10" cy="17" r="2" />
            </svg>
          </button>
        </div>
      </header>

      {tradingEnabled && (
        <div class="portfolio-bar" ref={pbarRef}>
          <div class="portfolio num">
            <div class="pstat">
              <div class="label">Portfolio</div>
              <div class="value">{usd(portfolio?.total)}</div>
            </div>
            <div class="pstat">
              <div class="label">Positions</div>
              <div class="value">{usd(portfolio?.positionsValue)}</div>
            </div>
            <div class="pstat">
              <div class="label">Cash</div>
              <div class="value green">{usd(portfolio?.cash)}</div>
            </div>
          </div>
        </div>
      )}

      <div class="filters">
        {portfolioErr && <div class="notice red">{portfolioErr}</div>}
        {board && !tradingEnabled && <div class="notice">Trading off: {board.tradingDisabledReason}. Viewing only.</div>}

        <div class="chips">
          {(
            [
              ["in", "Live"],
              ["pre", "Upcoming"],
              ["watch", "Watchlist"],
              ["active", "Active"],
            ] as ["in" | "pre" | "watch" | "active", string][]
          ).map(([k, label]) => (
            // Tapping the selected chip clears the filter (back to all games).
            <button
              class={`chip ${filter === k ? "on" : ""}`}
              aria-pressed={filter === k}
              onClick={() => setFilter(filter === k ? null : k)}
            >
              {label}
              <span class="count num">{counts[k]}</span>
            </button>
          ))}
        </div>
      </div>

      {boardErr && <div class="notice red" style="margin-top:12px">{boardErr}</div>}
      {!board && !boardErr && <div class="empty">Loading today’s games…</div>}
      {board && games.length === 0 && (
        <div class="empty">
          {!board.games.length
            ? "No college basketball markets today."
            : filter === "watch"
              ? "Tap the ☆ on a game to add it to your watchlist."
              : filter === "active"
              ? tradingEnabled
                ? "No open positions or orders in today’s games."
                : "Trading is off, so there are no positions to show."
              : "No games in this filter."}
        </div>
      )}

      <div class="list">
        {games.map((g) => (
          <GameCard
            key={g.eventTicker}
            game={g}
            live={g.espnId ? live[g.espnId] : undefined}
            orders={ordersByEvent[g.eventTicker] ?? []}
            positions={positionsByEvent[g.eventTicker] ?? []}
            watched={watched.has(g.eventTicker)}
            onToggleWatch={toggleWatch}
            tradingEnabled={tradingEnabled}
            onBuy={(game, team) => setTrade({ game, team })}
            onBox={(game) => setBoxGame(game.eventTicker)}
            onCancel={async (o) => {
              try {
                await api.cancel(o.orderId, o.ticker);
              } catch (e: any) {
                alert(`Cancel failed: ${e.message}`);
              }
              loadPortfolio();
            }}
          />
        ))}
      </div>

      {board && (
        <div class="updated">
          Updated {new Date(board.updated).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}
          {board.ranks.updated ? "" : " · rankings loading…"}
        </div>
      )}

      {trade && board && (
        <TradeSheet
          game={trade.game}
          team={trade.team}
          maxDollars={board.maxOrderDollars}
          cash={portfolio?.cash ?? null}
          kalshiEnv={board.kalshiEnv}
          onClose={() => setTrade(null)}
          onPlaced={loadPortfolio}
        />
      )}
      {boxBoardGame && <BoxScoreSheet game={boxBoardGame} onClose={() => setBoxGame(null)} />}
      {settings && board && <SettingsSheet board={board} onClose={() => setSettings(false)} onChanged={loadBoard} />}
    </div>
  );
}

function dateLabel(key: string) {
  const d = new Date(Date.UTC(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8), 12));
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
