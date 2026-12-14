"use client";

import { useCallback, useEffect, useState } from "react";
import { DIFFICULTIES, GAME_META, GAME_ORDER, padDrawNo } from "@/lib/games";
import type { DropResult, GameId, KenoResult, RecentDraw, Round, Settings, WheelResult, Difficulty } from "@/lib/types";

interface AdminData {
  settings: Settings;
  rounds: Record<GameId, Round | null>;
  recent: RecentDraw[];
  players: { id: string; name: string; coins: number; wins: number; staked: number }[];
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [data, setData] = useState<AdminData | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/settings", { cache: "no-store" });
    if (res.status === 401) {
      setAuthed(false);
      return;
    }
    if (!res.ok) {
      setError("Could not load the dashboard.");
      return;
    }
    setAuthed(true);
    setData(await res.json());
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 3000);
    const clock = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(timer);
      clearInterval(clock);
    };
  }, [load]);

  const login = async () => {
    setError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      setError("Wrong password.");
      return;
    }
    setPassword("");
    await load();
  };

  const update = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      setNote("Update failed.");
      return;
    }
    setNote("Saved.");
    await load();
    setTimeout(() => setNote(""), 1800);
  };

  const drawNow = async (game: GameId) => {
    await fetch("/api/admin/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game }),
    });
    setNote("Draw triggered.");
    await load();
    setTimeout(() => setNote(""), 1800);
  };

  const logout = async () => {
    await fetch("/api/admin/login", { method: "DELETE" });
    setAuthed(false);
  };

  if (authed === null) {
    return (
      <main className="shell admin-shell">
        <div className="loading-screen">
          <div className="spinner" />
          <p className="muted small">Loading host tools…</p>
        </div>
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="shell admin-shell">
        <header className="topbar">
          <div className="brand">
            <div className="logo-mark">H</div>
            <div>
              <h1 className="brand-title">HUGO</h1>
              <p className="brand-sub">Host dashboard</p>
            </div>
          </div>
        </header>
        <section className="panel" style={{ marginTop: 18, maxWidth: 420 }}>
          <h2 className="panel-title">Host sign in</h2>
          <p className="panel-sub">Only the host opens the games and sets the win chance.</p>
          <input
            className="input"
            style={{ marginTop: 12 }}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") login();
            }}
            placeholder="Admin password"
            autoFocus
          />
          {error && <div className="error-bar">{error}</div>}
          <button className="btn primary wide" onClick={login}>
            SIGN IN
          </button>
          <p className="hint">
            <a href="/" style={{ color: "var(--violet-soft)" }}>
              Back to the arena
            </a>
          </p>
        </section>
      </main>
    );
  }

  const settings = data?.settings;

  return (
    <main className="shell admin-shell">
      <header className="topbar">
        <div className="brand">
          <div className="logo-mark">H</div>
          <div>
            <h1 className="brand-title">HUGO</h1>
            <p className="brand-sub">Host dashboard</p>
          </div>
        </div>
        <div className="topbar-right">
          <a className="player-btn" href="/" style={{ textDecoration: "none" }}>
            Open arena
          </a>
          <button className="btn tiny ghost" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="spread">
          <div>
            <h2 className="panel-title">Room control</h2>
            <p className="panel-sub">
              Open the games so players can bet. Win chance sets how often the room wins.
            </p>
          </div>
          <div className="controls" style={{ marginTop: 0 }}>
            <button className="btn tiny" onClick={() => update({ action: "openAll" })}>
              Open all
            </button>
            <button className="btn tiny ghost" onClick={() => update({ action: "closeAll" })}>
              Close all
            </button>
          </div>
        </div>
        {note && <div className="hint" style={{ color: "var(--green)" }}>{note}</div>}
      </section>

      {settings && (
        <div className="admin-grid" style={{ marginTop: 14 }}>
          {GAME_ORDER.map((id) => {
            const round = data?.rounds[id] ?? null;
            const open = settings.open[id];
            const left = round ? Math.max(0, Math.ceil((round.endsAt - now) / 1000)) : 0;
            return (
              <div className="admin-card" key={id}>
                <div className="spread">
                  <div>
                    <h3>{GAME_META[id].name}</h3>
                    <p className="sub">
                      Round {round?.roundNo ?? "—"} · Draw{" "}
                      {round?.drawNo ? padDrawNo(round.drawNo) : "pending"}
                    </p>
                  </div>
                  <button
                    className={`switch${open ? " on" : ""}`}
                    onClick={() => update({ game: id, open: !open })}
                    aria-label={`Toggle ${GAME_META[id].name}`}
                  />
                </div>

                <div className="field">
                  <label>Win chance</label>
                  <select
                    className="select"
                    value={settings.difficulty[id]}
                    onChange={(e) =>
                      update({ game: id, difficulty: e.target.value as Difficulty })
                    }
                  >
                    {DIFFICULTIES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label} — {d.note}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Round length</label>
                  <select
                    className="select"
                    value={settings.drawSeconds[id]}
                    onChange={(e) => update({ game: id, drawSeconds: Number(e.target.value) })}
                  >
                    {[30, 45, 60, 90, 120, 180].map((s) => (
                      <option key={s} value={s}>
                        {s} seconds
                      </option>
                    ))}
                  </select>
                </div>

                <div className="spread" style={{ marginTop: 10 }}>
                  <div className="small muted">
                    {round
                      ? round.status === "betting"
                        ? `Betting · ${left}s left · ${round.tickets.length} tickets`
                        : `Reveal · ${round.tickets.length} tickets`
                      : "No round yet"}
                  </div>
                  <button className="btn tiny" onClick={() => drawNow(id)}>
                    Draw now
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <section className="panel" style={{ marginTop: 14 }}>
        <h2 className="panel-title">Recent draws</h2>
        <p className="panel-sub">Every draw is stored with its unique number.</p>
        <div style={{ overflowX: "auto", marginTop: 10 }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Draw</th>
                <th>Game</th>
                <th>Result</th>
                <th>Staked</th>
                <th>Paid</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recent ?? []).map((draw) => (
                <tr key={`${draw.game}-${draw.drawNo}`}>
                  <td style={{ color: "var(--cyan)", fontWeight: 800 }}>
                    {padDrawNo(draw.drawNo)}
                  </td>
                  <td>{GAME_META[draw.game].name}</td>
                  <td>{resultText(draw)}</td>
                  <td>{draw.totalStake}</td>
                  <td style={{ color: "var(--gold)", fontWeight: 700 }}>{draw.totalPaid}</td>
                </tr>
              ))}
              {!data?.recent.length && (
                <tr>
                  <td colSpan={5} className="muted">
                    No draws yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <h2 className="panel-title">Players</h2>
        <p className="panel-sub">Top balances in the room.</p>
        <div style={{ overflowX: "auto", marginTop: 10 }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Coins</th>
                <th>Wins</th>
                <th>Staked</th>
              </tr>
            </thead>
            <tbody>
              {(data?.players ?? []).map((player) => (
                <tr key={player.id}>
                  <td>{player.name}</td>
                  <td>{player.coins}</td>
                  <td>{player.wins}</td>
                  <td>{player.staked}</td>
                </tr>
              ))}
              {!data?.players.length && (
                <tr>
                  <td colSpan={4} className="muted">
                    No players yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="footer-note">HUGO host tools · changes apply to every player in real time</p>
    </main>
  );
}

function resultText(draw: RecentDraw): string {
  if (draw.game === "keno") return (draw.result as KenoResult).numbers.join(" · ");
  if (draw.game === "wheel") {
    const r = draw.result as WheelResult;
    return `${r.color} ${r.digit}`;
  }
  return (draw.result as DropResult).winners.join(" · ");
}
