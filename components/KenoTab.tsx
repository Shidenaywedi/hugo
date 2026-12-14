"use client";

import { useEffect, useState } from "react";
import { KENO_POOL, formatCoins, kenoBaseMultiplier } from "@/lib/games";
import type { KenoResult, Round, StateResponse } from "@/lib/types";
import type { Phase } from "@/lib/round";

export interface GameProps {
  state: StateResponse;
  round: Round | null;
  phase: Phase;
  now: number;
  busy: boolean;
  onBet: (payload: {
    stake: number;
    picks?: number[];
    color?: string;
    digit?: number;
    slot?: number;
  }) => Promise<boolean>;
}

const STAKES = [10, 50, 100, 250];

export default function KenoTab({ state, round, phase, now, busy, onBet }: GameProps) {
  const picked = round ? round.tickets.find((t) => t.playerId === state.player.id)?.picks : undefined;
  // Picks are kept locally so the player can repeat them every round.
  const [picks, setPicks] = useState<number[]>([]);
  const [stake, setStake] = useState(50);

  useEffect(() => {
    if (picked && picked.length) setPicks(picked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.roundNo]);

  const boosts = round?.boosts ?? {};
  const drawnRound = round && round.status === "drawn" ? round : null;
  const result = (drawnRound?.result as KenoResult | undefined) ?? null;
  const drawnNumbers = result?.numbers ?? [];
  const mine = (round?.tickets ?? []).filter((t) => t.playerId === state.player.id);
  const betting = phase === "betting";
  const coins = state.player.coins;

  const toggle = (n: number) => {
    if (!betting) return;
    setPicks((prev) => {
      if (prev.includes(n)) return prev.filter((x) => x !== n);
      if (prev.length >= 4) return prev;
      return [...prev, n].sort((a, b) => a - b);
    });
  };

  const play = async () => {
    if (picks.length < 3) return;
    const ok = await onBet({ stake, picks });
    if (!ok) return;
  };

  const lastDraw = state.recent.keno[0];

  const myWin = mine.some((t) => (t.payout ?? 0) > 0);
  const myPayout = mine.reduce((a, t) => a + (t.payout ?? 0), 0);

  return (
    <div>
      {phase === "reveal" && result && (
        <div className={`win-banner${myWin ? " win" : ""}`} style={{ marginBottom: 14 }}>
          <div className="wb-title">
            {myWin ? "🏆 YOU WIN!" : "Draw complete"}
          </div>
          <div className="wb-sub">
            Draw #{String(drawnRound?.drawNo).padStart(4, "0")} · {result.numbers.join(" · ")}
            {myWin ? ` · +${formatCoins(myPayout)} coins` : ""}
          </div>
        </div>
      )}
      <div className="spread" style={{ marginBottom: 12 }}>
        <div className="small muted">
          <strong style={{ color: "var(--ink)" }}>{picks.length}</strong> picked · choose 3 or 4
          {Object.keys(boosts).length > 0 && (
            <span style={{ color: "var(--gold)" }}> · ⚡ lightning on 2 numbers</span>
          )}
        </div>
        <button
          className="btn tiny"
          disabled={!betting}
          onClick={() => setPicks(samplePicks())}
        >
          Quick pick
        </button>
      </div>

      <div className="keno-grid">
        {Array.from({ length: KENO_POOL }, (_, i) => i + 1).map((n) => {
          const isPicked = picks.includes(n);
          const isDrawn = drawnNumbers.includes(n);
          const boost = Number(boosts[String(n)] ?? 0);
          return (
            <button
              key={n}
              className={`tile${isPicked ? " picked" : ""}${boost ? " boost" : ""}${
                isDrawn ? " drawn" : ""
              }`}
              data-boost={boost ? `${boost}x` : undefined}
              onClick={() => toggle(n)}
              disabled={!betting}
              aria-pressed={isPicked}
            >
              {n}
            </button>
          );
        })}
      </div>

      {result && (
        <div style={{ marginTop: 16 }}>
          <div className="result-headline">
            <span className="label">Drawn {formatClockShort(drawnRound?.resolvedAt, now)}</span>
            <span className="feed-no">#{String(drawnRound?.drawNo).padStart(4, "0")}</span>
          </div>
          <div className="balls">
            {result.numbers.map((n) => (
              <div
                key={n}
                className={`ball${boosts[String(n)] ? " boosted" : ""}${
                  picks.includes(n) ? " matched" : ""
                }`}
              >
                {n}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="controls">
        <div className="stake-row">
          {STAKES.map((s) => (
            <button
              key={s}
              className={`chip${stake === s ? " active" : ""}`}
              onClick={() => setStake(s)}
            >
              {s}
            </button>
          ))}
        </div>
        <button
          className="btn primary"
          disabled={!betting || picks.length < 3 || coins < stake || busy}
          onClick={play}
          style={{ flex: 1, minWidth: 150 }}
        >
          {betting ? `PLAY ${stake} COINS` : "BETTING CLOSED"}
        </button>
      </div>

      {picks.length > 0 && picks.length < 3 && (
        <div className="hint">Pick {3 - picks.length} more number(s).</div>
      )}
      {coins < stake && <div className="hint">Not enough coins for this stake. Claim a refill below.</div>}

      {mine.length > 0 && (
        <div className="ticket-list">
          {mine.map((t, i) => (
            <div className="ticket" key={i}>
              <span>Ticket {i + 1}</span>
              <span className="muted">{t.picks?.join(" · ") ?? "hidden until draw"}</span>
              <span className="stake">{t.stake} coins</span>
              {round?.status === "drawn" ? (
                <span className={`pay${t.payout > 0 ? "" : " miss"}`}>
                  {t.payout > 0 ? `+${formatCoins(t.payout)}` : "no win"}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {lastDraw && !result && (
        <div style={{ marginTop: 16 }}>
          <div className="result-headline">
            <span className="label">Last draw #{String(lastDraw.drawNo).padStart(4, "0")}</span>
          </div>
          <div className="balls">
            {(lastDraw.result as KenoResult).numbers.map((n) => (
              <div key={n} className="ball">
                {n}
              </div>
            ))}
          </div>
        </div>
      )}

      <table className="payout-table" style={{ marginTop: 14 }}>
        <tbody>
          <tr>
            <td>3 picks · 1 hit</td>
            <td>{kenoBaseMultiplier(3, 1)}x stake</td>
          </tr>
          <tr>
            <td>3 picks · 2 hits</td>
            <td>{kenoBaseMultiplier(3, 2)}x stake</td>
          </tr>
          <tr>
            <td>3 picks · 3 hits</td>
            <td>{kenoBaseMultiplier(3, 3)}x stake</td>
          </tr>
          <tr>
            <td>4 picks · 2 hits</td>
            <td>{kenoBaseMultiplier(4, 2)}x stake</td>
          </tr>
          <tr>
            <td>4 picks · 3 hits</td>
            <td>{kenoBaseMultiplier(4, 3)}x stake</td>
          </tr>
          <tr>
            <td>4 picks · 4 hits</td>
            <td>{kenoBaseMultiplier(4, 4)}x stake</td>
          </tr>
          <tr>
            <td>⚡ Hit a lightning number</td>
            <td>3x or 5x bonus</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function samplePicks(): number[] {
  const all = Array.from({ length: KENO_POOL }, (_, i) => i + 1);
  const out: number[] = [];
  while (out.length < 3) {
    const n = all[Math.floor(Math.random() * all.length)];
    if (!out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a - b);
}

function formatClockShort(resolvedAt: number | undefined, now: number): string {
  if (!resolvedAt) return "now";
  const diff = Math.max(0, Math.round((now - resolvedAt) / 1000));
  return diff < 2 ? "just now" : `${diff}s ago`;
}
