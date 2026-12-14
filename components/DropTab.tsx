"use client";

import { useState } from "react";
import { DROP_SLOTS, DROP_WINNERS, DROP_SLOT_PRICE, formatCoins } from "@/lib/games";
import { revealProgress } from "@/lib/round";
import type { DropResult, Round, StateResponse } from "@/lib/types";
import type { GameProps } from "./KenoTab";

export default function DropTab({ state, round, phase, now, busy, onBet }: GameProps) {
  const [selected, setSelected] = useState<number | null>(null);

  const drawnRound = round && round.status === "drawn" ? round : null;
  const result = (drawnRound?.result as DropResult | undefined) ?? null;
  const order = result?.order ?? [];
  const winners = result?.winners ?? [];
  const mine = (round?.tickets ?? []).filter((t) => t.playerId === state.player.id);
  const mySlots = mine.map((t) => t.slot ?? -1).filter((s) => s > 0);
  const taken = new Set((round?.tickets ?? []).map((t) => t.slot ?? -1));
  const betting = phase === "betting";
  const coins = state.player.coins;

  const progress = drawnRound ? revealProgress(drawnRound, now) : 0;
  const eliminatedTotal = Math.max(0, order.length - DROP_WINNERS);
  const eliminatedCount = Math.floor(progress * eliminatedTotal);
  const remaining = DROP_SLOTS - eliminatedCount;

  const stateOf = (slot: number): string => {
    if (result) {
      if (winners.includes(slot) && progress > 0.86) return "win";
      if (winners.includes(slot)) return "taken";
      const idx = order.indexOf(slot);
      if (idx >= 0 && idx < eliminatedCount) return "out";
      return "taken";
    }
    return taken.has(slot) ? "taken" : "";
  };

  const pot = Math.floor(((round?.totalStake ?? 0) / DROP_WINNERS) * 10) / 10;

  const myWin = mySlots.some((s) => winners.includes(s));
  const myPayout = mine.reduce((a, t) => a + (t.payout ?? 0), 0);

  return (
    <div>
      {phase === "reveal" && result && (
        <div className={`win-banner${myWin ? " win" : ""}`} style={{ marginBottom: 14 }}>
          <div className="wb-title">
            {myWin ? "🏆 YOU SURVIVED!" : "Drop complete"}
          </div>
          <div className="wb-sub">
            Draw #{String(drawnRound?.drawNo).padStart(4, "0")} · Survivors: {winners.join(", ")}
            {myWin ? ` · +${formatCoins(myPayout)} coins` : ""}
          </div>
        </div>
      )}
      <div className="spread" style={{ marginBottom: 10 }}>
        <div className="small muted">
          <strong style={{ color: "var(--ink)" }}>{taken.size}</strong> / {DROP_SLOTS} slots taken ·{" "}
          <strong style={{ color: "var(--gold)" }}>{formatCoins(Math.floor((round?.totalStake ?? 0) / DROP_WINNERS))}</strong>{" "}
          coins per survivor
        </div>
        <div className="small muted">
          Your slots:{" "}
          <strong style={{ color: "var(--ink)" }}>{mySlots.length ? mySlots.join(", ") : "none"}</strong>
        </div>
      </div>

      {drawnRound && progress > 0.02 && (
        <div className="wave-tag">
          ⚡ Eliminating · TOP {Math.max(DROP_WINNERS, remaining)} · draw #
          {String(drawnRound.drawNo).padStart(4, "0")}
        </div>
      )}

      <div className="slot-grid">
        {Array.from({ length: DROP_SLOTS }, (_, i) => i + 1).map((slot) => {
          const s = stateOf(slot);
          const isMine = mySlots.includes(slot);
          return (
            <button
              key={slot}
              className={`slot${s === "taken" ? " taken" : ""}${s === "out" ? " out" : ""}${
                s === "win" ? " win" : ""
              }${isMine ? " mine" : ""}${selected === slot ? " taken" : ""}`}
              disabled={!betting || taken.has(slot) || busy}
              onClick={() => setSelected(slot === selected ? null : slot)}
              title={taken.has(slot) ? "Taken" : `Slot ${slot}`}
            >
              {slot}
            </button>
          );
        })}
      </div>

      <div className="controls">
        <button
          className="btn gold"
          disabled={!betting || selected === null || coins < DROP_SLOT_PRICE || busy}
          onClick={async () => {
            if (selected === null) return;
            const ok = await onBet({ stake: DROP_SLOT_PRICE, slot: selected });
            if (ok) setSelected(null);
          }}
          style={{ flex: 1, minWidth: 180 }}
        >
          {selected === null
            ? "SELECT A SLOT"
            : `BUY SLOT ${selected} · ${DROP_SLOT_PRICE} COINS`}
        </button>
      </div>

      {selected !== null && (
        <div className="hint">
          Slot {selected} is free. It costs {DROP_SLOT_PRICE} coins. The last 3 slots share the pot.
        </div>
      )}

      {mine.length > 0 && (
        <div className="ticket-list">
          {mine.map((t, i) => (
            <div className="ticket" key={i}>
              <span>Slot {t.slot}</span>
              <span className="stake">{t.stake} coins</span>
              {round?.status === "drawn" ? (
                <span className={`pay${t.payout > 0 ? "" : " miss"}`}>
                  {t.payout > 0 ? `+${formatCoins(t.payout)}` : "eliminated"}
                </span>
              ) : (
                <span className="pay" style={{ color: "var(--muted)", fontWeight: 600 }}>
                  live
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="hint">
        Pot per survivor: <strong>{formatCoins(Math.floor(pot))}</strong> coins. Slots drop in waves
        every round until {DROP_WINNERS} remain.
      </div>
    </div>
  );
}
