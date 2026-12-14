"use client";

import { COLORS, padDrawNo } from "@/lib/games";
import type { DropResult, GameId, KenoResult, RecentDraw, WheelResult } from "@/lib/types";

export default function RecentDraws({ game, draws }: { game: GameId; draws: RecentDraw[] }) {
  if (!draws.length) {
    return <div className="feed-empty">No draws stored yet. The first round is loading.</div>;
  }
  return (
    <div className="feed">
      {draws.map((draw) => (
        <div className="feed-row" key={`${draw.game}-${draw.drawNo}`}>
          <span className="feed-no">{padDrawNo(draw.drawNo)}</span>
          <div className="feed-nums">
            {game === "keno" &&
              (draw.result as KenoResult).numbers.map((n) => (
                <span className="mini-ball" key={n}>
                  {n}
                </span>
              ))}
            {game === "wheel" && (
              <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background:
                      COLORS.find((c) => c.id === (draw.result as WheelResult).color)?.hex ?? "#fff",
                  }}
                />
                <span style={{ textTransform: "capitalize" }}>
                  {(draw.result as WheelResult).color} {(draw.result as WheelResult).digit}
                </span>
              </span>
            )}
            {game === "drop" &&
              (draw.result as DropResult).winners.map((slot) => (
                <span className="mini-ball" key={slot}>
                  {slot}
                </span>
              ))}
          </div>
          <span className="feed-payout">
            {draw.winners.length ? `${draw.winners[0].name} +${draw.winners[0].payout}` : "no win"}
          </span>
        </div>
      ))}
    </div>
  );
}
