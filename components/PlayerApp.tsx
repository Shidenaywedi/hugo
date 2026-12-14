"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GAME_META, GAME_ORDER, formatCoins, padDrawNo } from "@/lib/games";
import { formatClock, getPhase, roundProgress, secondsLeft } from "@/lib/round";
import type { GameId, StateResponse } from "@/lib/types";
import DropTab from "./DropTab";
import KenoTab from "./KenoTab";
import RecentDraws from "./RecentDraws";
import WheelTab from "./WheelTab";

type Toast = { text: string; kind: "good" | "bad" };

export default function PlayerApp() {
  const [pid, setPid] = useState("");
  const [name, setName] = useState("");
  const [draftName, setDraftName] = useState("");
  const [nameOpen, setNameOpen] = useState(false);
  const [state, setState] = useState<StateResponse | null>(null);
  const [active, setActive] = useState<GameId>("keno");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  const offset = useRef(0);

  useEffect(() => {
    const stored =
      window.localStorage.getItem("hugo.playerId") ||
      (typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2));
    window.localStorage.setItem("hugo.playerId", stored);
    setPid(stored);
    const saved = window.localStorage.getItem("hugo.name") || "";
    if (saved) {
      setName(saved);
      setDraftName(saved);
    } else {
      setDraftName(`Player${Math.floor(Math.random() * 900) + 100}`);
      setNameOpen(true);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!pid) return;
    try {
      const params = new URLSearchParams({ p: pid });
      if (name) params.set("n", name);
      const res = await fetch(`/api/state?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Server error ${res.status}`);
      }
      const data = (await res.json()) as StateResponse;
      offset.current = data.serverNow - Date.now();
      setState(data);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, [pid, name]);

  useEffect(() => {
    if (!pid) return;
    refresh();
    const timer = setInterval(refresh, 1600);
    return () => clearInterval(timer);
  }, [pid, refresh]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const serverNow = now + offset.current;

  const showToast = (text: string, kind: "good" | "bad") => setToast({ text, kind });

  const bet = useCallback(
    async (payload: {
      stake: number;
      picks?: number[];
      color?: string;
      digit?: number;
      slot?: number;
    }) => {
      if (!state) return false;
      setBusy(true);
      try {
        const res = await fetch("/api/bet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId: pid, name: state.player.name, game: active, ...payload }),
        });
        const data = await res.json();
        if (!data.ok) {
          showToast(data.error || "Bet failed.", "bad");
          return false;
        }
        showToast("Ticket placed. Good luck!", "good");
        await refresh();
        return true;
      } catch {
        showToast("Network error. Try again.", "bad");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [active, pid, refresh, state],
  );

  const claim = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: pid }),
      });
      const data = await res.json();
      showToast(data.ok ? "500 coins added." : data.error || "Cannot claim now.", data.ok ? "good" : "bad");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const saveName = () => {
    const clean = draftName.trim().slice(0, 16) || "Guest";
    window.localStorage.setItem("hugo.name", clean);
    setName(clean);
    setNameOpen(false);
  };

  if (!state) {
    return (
      <main className="shell">
        <div className="loading-screen">
          <div className="spinner" />
          <div>
            <h1 style={{ letterSpacing: 6, margin: 0, fontSize: 26 }}>HUGO</h1>
            <p className="muted small">Connecting to the live arena…</p>
          </div>
          {error && <div className="error-bar">{error}</div>}
        </div>
      </main>
    );
  }

  const round = state.rounds[active];
  const open = state.settings.open[active];
  const phase = getPhase(round, open, serverNow);
  const left = secondsLeft(round, phase, serverNow);
  const progress = roundProgress(round, phase, serverNow);
  const lastDraw = state.recent[active][0];
  const game = GAME_META[active];
  const GameView = active === "keno" ? KenoTab : active === "wheel" ? WheelTab : DropTab;
  const gameProps = { state, round, phase, now: serverNow, busy, onBet: bet };

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="logo-mark">H</div>
          <div>
            <h1 className="brand-title">HUGO</h1>
            <p className="brand-sub">Live Arena · Global Timer</p>
          </div>
        </div>
        <div className="topbar-right">
          <div className="coin-pill">
            <span className="coin-dot" />
            {formatCoins(state.player.coins)}
          </div>
          <button className="player-btn" onClick={() => setNameOpen(true)}>
            <span className="avatar">{(state.player.name || "G").slice(0, 1).toUpperCase()}</span>
            {state.player.name || "Guest"}
          </button>
        </div>
      </header>

      <nav className="tabs">
        {GAME_ORDER.map((id) => (
          <button
            key={id}
            className={`tab${active === id ? " active" : ""}`}
            onClick={() => setActive(id)}
          >
            <span className={`tab-dot ${state.settings.open[id] ? "live" : "closed"}`} />
            {GAME_META[id].tab}
          </button>
        ))}
      </nav>

      <div className="arena">
        <div>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2 className="panel-title">{game.name}</h2>
                <p className="panel-sub">{game.tagline}</p>
              </div>
            </div>

            <div className="round-strip">
              <span
                className={`badge ${
                  phase === "reveal" ? "reveal" : phase === "waiting" || !open ? "closed" : "open"
                }`}
              >
                {!open
                  ? "LOCKED BY HOST"
                  : phase === "betting"
                    ? "BETTING OPEN"
                    : phase === "waiting"
                      ? "NEXT ROUND"
                      : "DRAWING"}
              </span>
              <span className="draw-chip">
                ROUND {round ? round.roundNo : "—"} · LAST DRAW{" "}
                {lastDraw ? padDrawNo(lastDraw.drawNo) : "—"}
              </span>
              <div className="timer">
                <div className="timer-label">
                  {phase === "betting"
                    ? "Draw in"
                    : phase === "waiting"
                      ? "Opens in"
                      : phase === "reveal"
                        ? "Next round"
                        : "Closed"}
                </div>
                <div
                  className={`timer-value${
                    phase === "betting" && left <= 10 ? " urgent" : ""
                  }`}
                >
                  {open ? formatClock(left) : "--:--"}
                </div>
              </div>
            </div>
            <div className="timer-bar">
              <div
                className="timer-fill"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>

            {open ? (
              <GameView {...gameProps} />
            ) : (
              <div className="lock-screen">
                <div className="lock-icon">🔒</div>
                <div className="lock-title">{game.name} is closed</div>
                <div className="lock-text">
                  The host opens the games. Results still update live for everyone, so watch the
                  draw number below and stay ready.
                </div>
                <div className="draw-chip" style={{ marginTop: 8 }}>
                  LAST DRAW {lastDraw ? padDrawNo(lastDraw.drawNo) : "—"}
                </div>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="spread" style={{ marginBottom: 12 }}>
              <h2 className="panel-title">Recent draws · {game.name}</h2>
              <span className="small muted">Draw numbers are unique and never repeat</span>
            </div>
            <RecentDraws game={active} draws={state.recent[active]} />
          </section>
        </div>

        <aside>
          <section className="panel">
            <h2 className="panel-title">Your account</h2>
            <div className="stat-row" style={{ marginTop: 12 }}>
              <div className="stat">
                <div className="stat-label">Coins</div>
                <div className="stat-value" style={{ color: "var(--gold)" }}>
                  {formatCoins(state.player.coins)}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Wins</div>
                <div className="stat-value" style={{ color: "var(--green)" }}>
                  {state.player.wins}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Staked</div>
                <div className="stat-value">{formatCoins(state.player.staked)}</div>
              </div>
            </div>
            {state.player.coins < 100 ? (
              <button className="btn gold wide" onClick={claim} disabled={busy}>
                CLAIM 500 FREE COINS
              </button>
            ) : (
              <p className="hint" style={{ marginTop: 4 }}>
                Balance under 100 coins? A free refill button appears here.
              </p>
            )}
          </section>

          <section className="panel">
            <h2 className="panel-title">Hall of wins</h2>
            <p className="panel-sub">Every win is stored in the room ledger.</p>
            <div style={{ marginTop: 8 }}>
              {state.hall.length === 0 && (
                <div className="feed-empty">No wins yet. Be the first.</div>
              )}
              {state.hall.map((win, i) => (
                <div className="win-row" key={`${win.drawNo}-${i}`}>
                  <span className="win-name">{win.name}</span>
                  <span className="win-tag">{padDrawNo(win.drawNo)}</span>
                  <span className="win-amount">+{formatCoins(win.payout)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <h2 className="panel-title">Your last wins</h2>
            <div style={{ marginTop: 8 }}>
              {state.myWins.length === 0 && (
                <div className="feed-empty">Your wins appear here after a draw.</div>
              )}
              {state.myWins.slice(0, 8).map((win, i) => (
                <div className="win-row" key={`${win.drawNo}-${i}`}>
                  <span className="win-name">
                    {GAME_META[win.game].name}
                    <span className="win-tag"> · {win.detail}</span>
                  </span>
                  <span className="win-tag">{padDrawNo(win.drawNo)}</span>
                  <span className="win-amount">+{formatCoins(win.payout)}</span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      <p className="footer-note">
        HUGO · one global clock for every player · every draw keeps a unique number ·{" "}
        <a href="/admin" style={{ color: "var(--violet-soft)" }}>
          Host dashboard
        </a>
      </p>

      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}

      {nameOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(4,4,12,0.78)",
            backdropFilter: "blur(6px)",
            display: "grid",
            placeItems: "center",
            zIndex: 50,
            padding: 20,
          }}
        >
          <div className="panel" style={{ width: "min(380px, 92vw)" }}>
            <h2 className="panel-title">Enter the arena</h2>
            <p className="panel-sub">Pick a name. It shows on your wins.</p>
            <input
              className="input"
              style={{ marginTop: 12 }}
              value={draftName}
              maxLength={16}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
              }}
              placeholder="Your player name"
              autoFocus
            />
            <button className="btn primary wide" onClick={saveName}>
              PLAY NOW
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
