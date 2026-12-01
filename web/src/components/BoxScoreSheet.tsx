import { useEffect, useState } from "preact/hooks";
import type { BoardGame, LiveGame } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { CloseIcon, Sheet } from "./Sheet.tsx";

// Two column sets so the table always fits a phone screen without sideways scrolling.
// Wider columns for "made-attempted" stats.
const WIDE = new Set(["FG", "3PT", "FT"]);

const VIEWS: Record<string, string[]> = {
  Basic: ["MIN", "PTS", "REB", "AST", "FG", "3PT", "PF"],
  More: ["FT", "OREB", "DREB", "STL", "BLK", "TO"],
};

export function BoxScoreSheet(props: { game: BoardGame; onClose: () => void }) {
  const { game } = props;
  const [data, setData] = useState<LiveGame | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [side, setSide] = useState(0);
  const [view, setView] = useState<"Basic" | "More">("Basic");

  useEffect(() => {
    if (!game.espnId) return;
    let alive = true;
    const load = () =>
      api
        .box(game.espnId!)
        .then((d) => alive && (setData(d), setErr(null)))
        .catch((e) => alive && setErr(e.message));
    load();
    const t = game.state === "in" ? setInterval(load, 15000) : undefined;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [game.espnId]);

  const team = game.teams[side];
  const box = data?.box;
  const teamBox = box?.teams.find((t) => t.id === team.espnId);
  const cols = VIEWS[view].map((c) => ({ c, i: box?.labels.indexOf(c) ?? -1 })).filter((x) => x.i >= 0);

  return (
    <Sheet onClose={props.onClose}>
      <div class="sheet-head">
        <div>
          <div class="sheet-title num">
            {game.teams[0].abbr} {game.teams[0].score ?? ""} – {game.teams[1].score ?? ""} {game.teams[1].abbr}
          </div>
          <div class="sheet-sub">{game.detail}</div>
        </div>
        <span class="spacer" />
        <button class="icon-btn" onClick={props.onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      <div class="tabs">
        {game.teams.map((t, i) => (
          <button class={`chip ${side === i ? "on" : ""}`} onClick={() => setSide(i)}>
            {t.name}
          </button>
        ))}
      </div>
      <div class="seg" style="margin-bottom:10px">
        {(["Basic", "More"] as const).map((v) => (
          <button class={view === v ? "on" : ""} onClick={() => setView(v)}>
            {v}
          </button>
        ))}
      </div>

      {err && <div class="msg err">{err}</div>}
      {!data && !err && <div class="muted">Loading…</div>}
      {data && !teamBox && <div class="muted">No box score yet.</div>}
      {teamBox && (
        <table class="box-table num">
          <thead>
            <tr>
              <th>Player</th>
              {cols.map(({ c }) => (
                <th style={WIDE.has(c) ? { width: "15%" } : undefined}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teamBox.players.map((p) => (
              <tr class={p.starter ? "" : "bench"}>
                <td>
                  {p.name}
                  {p.pos ? <span class="faint"> {p.pos}</span> : null}
                </td>
                {cols.map(({ i }) => (
                  <td>{p.stats[i] ?? ""}</td>
                ))}
              </tr>
            ))}
            {teamBox.totals.length > 0 && (
              <tr class="total">
                <td>Team</td>
                {cols.map(({ i }) => (
                  <td>{teamBox.totals[i] ?? ""}</td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      )}
    </Sheet>
  );
}
