import type { Round } from "./types";

export type Phase = "locked" | "waiting" | "betting" | "reveal";

export function getPhase(round: Round | null, open: boolean, now: number): Phase {
  if (!round) return "waiting";
  if (!open) return "locked";
  if (now < round.startsAt) return "waiting";
  if (round.status === "betting" && now < round.endsAt) return "betting";
  return "reveal";
}

export function secondsLeft(round: Round | null, phase: Phase, now: number): number {
  if (!round) return 0;
  if (phase === "betting") return Math.max(0, Math.ceil((round.endsAt - now) / 1000));
  if (phase === "waiting") return Math.max(0, Math.ceil((round.startsAt - now) / 1000));
  if (phase === "reveal") {
    if (round.status === "drawn") {
      return Math.max(0, Math.ceil((round.resolvedAt + round.revealSeconds * 1000 - now) / 1000));
    }
    return 3;
  }
  return 0;
}

export function roundProgress(round: Round | null, phase: Phase, now: number): number {
  if (!round) return 0;
  if (phase === "betting") {
    const total = round.endsAt - round.startsAt;
    if (total <= 0) return 0;
    return Math.min(1, Math.max(0, (now - round.startsAt) / total));
  }
  return 0;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

/** Reveal progress 0..1 for the elimination animation. */
export function revealProgress(round: Round | null, now: number): number {
  if (!round || round.status !== "drawn" || !round.resolvedAt) return 0;
  const total = Math.max(1, round.revealSeconds * 1000);
  return Math.min(1, Math.max(0, (now - round.resolvedAt) / total));
}
