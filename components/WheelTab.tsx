"use client";

import { useEffect, useState } from "react";
import { COLORS, formatCoins } from "@/lib/games";
import type { Round, StateResponse, WheelResult } from "@/lib/types";
import type { GameProps } from "./KenoTab";

const STAKES = [10, 50, 100, 250];

export default function WheelTab({ state, round, phase, now, busy, onBet }: GameProps) {
  const [color, setColor] = useState("gold");
  const [digit, setDigit] = useState(7);
  const [stake, setStake] = useState(50);

  const mine = (round?.tickets ?? []).find((t) => t.playerId === state.player.id);
  useEffect(() => {
    if (mine?.color) setColor(mine.color);
    if (typeof mine?.digit === "number") setDigit(mine.digit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.roundNo]);

  const drawnRound = round && round.status === "drawn" ? round : null;
  const result = (drawnRound?.result as WheelResult | undefined) ?? null;
  const lastDraw = state.recent.wheel[0];
  const shown = result ?? ((lastDraw?.result as WheelResult | undefined) ?? null);
  const betting = phase === "betting";
  const coins = state.player.coins;

  const colorIndex = shown ? COLORS.findIndex((c) => c.id === shown.color) : -1;
  const angle = colorIndex >= 0 ? 1440 - (colorIndex * 90 + 45) : 0;

  const myTicket = (round?.tickets ?? []).find((t) => t.playerId === state.player.id);
  const myWin = !!result && (myTicket?.payout ?? 0) > 0;
  const myPayout = myTicket?.payout ?? 0;

  return (
    <div>
      {phase === "reveal" && result && (
        <div className={`win-banner${myWin ? " win" : ""}`} style={{ marginBottom: 14 }}>
          <div className="wb-title">
            {myWin ? "🏆 YOU WIN!" : "Draw complete"}
          </div>
          <div className="wb-sub">
            Draw #{String(drawnRound?.drawNo ?? lastDraw?.drawNo ?? 0).padStart(4, "0")} · {result.color.toUpperCase()} {result.digit}
            {myWin ? ` · +${formatCoins(myPayout)} coins` : ""}
          </div>
        </div>
      )}
      <div className="wheel-wrap">
      <div className="wheel-stage">
        <div className="wheel-pointer" />
        <div
          className={`wheel${phase === "betting" || phase === "waiting" ? " spinning" : ""}`}
          style={
            result
              ? { transform: `rotate(${angle}deg)`, transition: "transform 2.4s cubic-bezier(.15,.9,.1,1)" }
              : undefined
          }
        />
        <div className="wheel-center">
          <div className="wheel-result">
            {shown ? (
              <>
                <div className="big" style={{ color: colorHexOf(shown.color) }}>
                  {shown.digit}
                </div>
                <div className="small">{shown.color}</div>
              </>
            ) : (
              <>
                <div className="big">?</div>
                <div className="small">waiting</div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="wheel-controls">
        <div className="small muted" style={{ marginBottom: 8 }}>
          Your combo: <strong style={{ color: colorHexOf(color) }}>{color.toUpperCase()}</strong> ·{" "}
          <strong style={{ color: "var(--ink)" }}>{digit}</strong>
        </div>

        <div className="color-row">
          {COLORS.map((c) => (
            <button
              key={c.id}
              className={`color-btn${color === c.id ? " active" : ""}`}
              style={{ background: c.hex }}
              onClick={() => setColor(c.id)}
              disabled={!betting}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="digit-row">
          {Array.from({ length: 10 }, (_, d) => (
            <button
              key={d}
              className={`digit-btn${digit === d ? " active" : ""}${
                shown && shown.digit === d && result ? " hit" : ""
              }`}
              onClick={() => setDigit(d)}
              disabled={!betting}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="controls" style={{ marginTop: 0 }}>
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
            disabled={!betting || coins < stake || busy}
            onClick={() => onBet({ stake, color, digit })}
            style={{ flex: 1, minWidth: 130 }}
          >
            {betting ? `SPIN ${stake}` : "BETTING CLOSED"}
          </button>
        </div>


        <div className="ticket-list">
          {(round?.tickets ?? [])
            .filter((t) => t.playerId === state.player.id)
            .map((t, i) => (
              <div className="ticket" key={i}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: colorHexOf(t.color ?? ""),
                    display: "inline-block",
                  }}
                />
                <span>
                  {t.color?.toUpperCase()} {t.digit}
                </span>
                <span className="stake">{t.stake} coins</span>
                {round?.status === "drawn" ? (
                  <span className={`pay${t.payout > 0 ? "" : " miss"}`}>
                    {t.payout > 0 ? `+${formatCoins(t.payout)}` : "no win"}
                  </span>
                ) : null}
              </div>
            ))}
        </div>

        <table className="payout-table" style={{ marginTop: 12 }}>
          <tbody>
            <tr>
              <td>Color only</td>
              <td>1.8x</td>
            </tr>
            <tr>
              <td>Digit only</td>
              <td>4x</td>
            </tr>
            <tr>
              <td>Color + Digit</td>
              <td>20x</td>
            </tr>
          </tbody>
        </table>
        {lastDraw && !result && (
          <div className="hint">
            Last wheel draw #{String(lastDraw.drawNo).padStart(4, "0")}:{" "}
            <strong>
              {(lastDraw.result as WheelResult).color} {(lastDraw.result as WheelResult).digit}
            </strong>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

function colorHexOf(id: string): string {
  return COLORS.find((c) => c.id === id)?.hex ?? "#8b8bff";
}
