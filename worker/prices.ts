import { type Candle, candlesticks } from "./kalshi.ts";
import { cached, type Env, toCents } from "./util.ts";
import type { ChartData } from "../shared/types.ts";

/** Opening/closing prices per market ticker, stored per ET date. */
export interface PxDoc {
  open: Record<string, number | null>;
  close: Record<string, number | null>;
}

const lastTrade = (c: Candle) => toCents(c.price?.close_dollars) ?? toCents(c.price?.previous_dollars);

/** First traded price in a candle series. */
export function openFrom(candles: Candle[]): number | null {
  for (const c of candles) {
    const v = toCents(c.price?.open_dollars) ?? toCents(c.price?.close_dollars);
    if (v !== null) return v;
  }
  return null;
}

/** Last traded price at or before `tipTs` (candles must cover the run-up to tip). */
export function closeFrom(candles: Candle[], tipTs: number): number | null {
  let v: number | null = null;
  for (const c of candles) {
    if (c.end_period_ts > tipTs) break;
    const p = lastTrade(c);
    if (p !== null) v = p;
  }
  return v;
}

export function getPx(env: Env, dateKey: string): Promise<PxDoc> {
  return cached(`px:${dateKey}`, 30_000, async () => (await env.KV.get<PxDoc>(`px:${dateKey}`, "json")) ?? { open: {}, close: {} });
}

export interface PxTarget {
  tickers: string[];
  openTime: number; // unix s, market open
  tipTs: number | null; // unix s
}

/**
 * Fill in missing opening and closing prices for the given games.
 * Opening price: first trade since the market opened.
 * Closing price: last trade at or before tip-off (set once tip has passed).
 */
export async function updatePx(env: Env, dateKey: string, targets: PxTarget[]): Promise<PxDoc> {
  const doc = (await env.KV.get<PxDoc>(`px:${dateKey}`, "json")) ?? { open: {}, close: {} };
  const now = Math.floor(Date.now() / 1000);
  let changed = false;

  // Opening prices: hourly candles from the earliest open time.
  const needOpen = targets.filter((t) => t.tickers.some((k) => doc.open[k] == null));
  if (needOpen.length) {
    const start = Math.min(...needOpen.map((t) => t.openTime));
    const candles = await candlesticks(needOpen.flatMap((t) => t.tickers), start, now, 60);
    for (const t of needOpen)
      for (const k of t.tickers) {
        const v = openFrom(candles[k] ?? []);
        if (v !== null) {
          doc.open[k] = v;
          changed = true;
        }
      }
  }

  // Closing prices: 1-minute candles for the 90 minutes before tip, grouped by tip time.
  const needClose = targets.filter((t) => t.tipTs && t.tipTs + 60 <= now && t.tickers.some((k) => doc.close[k] == null));
  const byTip = new Map<number, string[]>();
  for (const t of needClose) byTip.set(t.tipTs!, [...(byTip.get(t.tipTs!) ?? []), ...t.tickers]);
  for (const [tip, tickers] of byTip) {
    const candles = await candlesticks(tickers, tip - 90 * 60, tip, 1);
    for (const k of tickers) {
      const v = closeFrom(candles[k] ?? [], tip);
      if (v !== null) {
        doc.close[k] = v;
        changed = true;
      }
    }
  }

  if (changed) await env.KV.put(`px:${dateKey}`, JSON.stringify(doc), { expirationTtl: 14 * 86400 });
  return doc;
}

/** Minutes of pre-tip trading the chart shows once a game has started. */
export const PRE_TIP_WINDOW_SEC = 15 * 60;

/** Price history for one game: hourly until 15 minutes before tip, then 1-minute. */
export function chart(env: Env, eventTicker: string, target: PxTarget, dateKey: string): Promise<ChartData> {
  return cached(`chart:${eventTicker}`, 60_000, async () => {
    const now = Math.floor(Date.now() / 1000);
    const tip = target.tipTs && target.tipTs < now ? target.tipTs : null;
    const fine = tip ? Math.max(target.openTime, tip - PRE_TIP_WINDOW_SEC) : null;
    const hourly = await candlesticks(target.tickers, target.openTime, fine ?? now, 60);
    const minute = fine ? await candlesticks(target.tickers, fine, Math.min(now, tip! + 4 * 3600), 1) : {};
    const series: ChartData["series"] = {};
    for (const k of target.tickers) {
      const pts: [number, number][] = [];
      for (const c of [...(hourly[k] ?? []), ...((minute as Record<string, Candle[]>)[k] ?? [])]) {
        const v = lastTrade(c);
        if (v === null) continue;
        if (pts.length && pts[pts.length - 1][0] >= c.end_period_ts) continue;
        pts.push([c.end_period_ts, v]);
      }
      series[k] = pts;
    }
    const px = await getPx(env, dateKey);
    return {
      eventTicker,
      tip: target.tipTs ? new Date(target.tipTs * 1000).toISOString() : null,
      series,
      open: Object.fromEntries(target.tickers.map((k) => [k, px.open[k] ?? openFrom(hourly[k] ?? [])])),
      close: Object.fromEntries(target.tickers.map((k) => [k, px.close[k] ?? null])),
    };
  });
}
