import { useEffect, useState } from "preact/hooks";
import type { ChartData } from "../../../shared/types.ts";
import { api } from "../api.ts";

const COLORS = ["#5aa9ff", "#2bd19b"];

export function PriceChart(props: { eventTicker: string; tickers: [string, string]; labels: [string, string]; refreshKey: number }) {
  const [data, setData] = useState<ChartData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .chart(props.eventTicker)
      .then((d) => alive && (setData(d), setErr(null)))
      .catch((e) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [props.eventTicker, props.refreshKey]);

  if (err) return <div class="muted" style="font-size:12px">Chart unavailable: {err}</div>;
  if (!data) return <div class="chart" />;

  const W = 300;
  const H = 110;
  const all = props.tickers.flatMap((t) => data.series[t] ?? []);
  if (all.length < 2) return <div class="muted" style="font-size:12px">Not enough trading yet for a chart.</div>;
  const t0 = Math.min(...all.map((p) => p[0]));
  const t1 = Math.max(...all.map((p) => p[0]));
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  const y = (c: number) => H - (c / 100) * H;
  const tipTs = data.tip ? Date.parse(data.tip) / 1000 : null;

  return (
    <div>
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="Price history">
        {[25, 50, 75].map((g) => (
          <line x1="0" x2={W} y1={y(g)} y2={y(g)} stroke="#242932" stroke-width="1" vector-effect="non-scaling-stroke" />
        ))}
        {tipTs && tipTs > t0 && tipTs < t1 && (
          <line
            x1={x(tipTs)}
            x2={x(tipTs)}
            y1="0"
            y2={H}
            stroke="#8b929c"
            stroke-dasharray="3 3"
            stroke-width="1"
            vector-effect="non-scaling-stroke"
          />
        )}
        {props.tickers.map((t, i) => {
          const pts = data.series[t] ?? [];
          if (!pts.length) return null;
          // Step line: price holds until the next trade.
          let d = `M${x(pts[0][0])},${y(pts[0][1])}`;
          for (let k = 1; k < pts.length; k++) d += `H${x(pts[k][0])}V${y(pts[k][1])}`;
          d += `H${W}`;
          return <path d={d} fill="none" stroke={COLORS[i]} stroke-width="2" vector-effect="non-scaling-stroke" />;
        })}
      </svg>
      <div class="chart-legend">
        {props.tickers.map((t, i) => (
          <span>
            <span class="swatch" style={{ background: COLORS[i] }} />
            {props.labels[i]}
          </span>
        ))}
        {tipTs && tipTs < t1 && <span>┆ tip-off</span>}
        <span style="margin-left:auto">since open · 0–100¢</span>
      </div>
    </div>
  );
}
