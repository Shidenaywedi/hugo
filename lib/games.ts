import type {
  Difficulty,
  DropResult,
  GameId,
  KenoResult,
  RoundResult,
  Settings,
  Ticket,
  WheelResult,
} from "./types";

export const KENO_POOL = 100;
export const KENO_DRAWS = 20;
export const DROP_SLOTS = 100;
export const DROP_WINNERS = 3;
export const DROP_SLOT_PRICE = 10;
export const START_COINS = 1000;
export const STAKE_OPTIONS = [10, 50, 100, 250];
export const CLAIM_AMOUNT = 500;
export const CLAIM_COOLDOWN_MS = 60_000;

export interface GameMeta {
  id: GameId;
  name: string;
  tab: string;
  tagline: string;
  drawSeconds: number;
  revealSeconds: number;
}

export const GAME_META: Record<GameId, GameMeta> = {
  keno: {
    id: "keno",
    name: "Mini Keno",
    tab: "Mini Keno",
    tagline: "Pick 3 or 4 of 20. Five balls fall. Lightning numbers pay extra.",
    drawSeconds: 60,
    revealSeconds: 20,
  },
  wheel: {
    id: "wheel",
    name: "Color Wheel",
    tab: "Color Wheel",
    tagline: "Pick one color and one digit. Watch the wheel land your combo.",
    drawSeconds: 30,
    revealSeconds: 10,
  },
  drop: {
    id: "drop",
    name: "Elimination Drop",
    tab: "Elimination Drop",
    tagline: "100 slots. Slots drop wave by wave. The last 3 survive.",
    drawSeconds: 120,
    revealSeconds: 14,
  },
};

export const GAME_ORDER: GameId[] = ["keno", "wheel", "drop"];

export interface ColorDef {
  id: string;
  label: string;
  hex: string;
}

export const COLORS: ColorDef[] = [
  { id: "red", label: "Red", hex: "#ff4d6d" },
  { id: "gold", label: "Gold", hex: "#ffc93c" },
  { id: "blue", label: "Blue", hex: "#4d9dff" },
  { id: "green", label: "Green", hex: "#39e58c" },
];

export function colorHex(id: string | undefined): string {
  return COLORS.find((c) => c.id === id)?.hex ?? "#8b8bff";
}

export interface DifficultyDef {
  id: Difficulty;
  label: string;
  note: string;
  target: number;
}

/** target = how much coin the room gets back per 1 coin staked. */
export const DIFFICULTIES: DifficultyDef[] = [
  { id: "low", label: "Low", note: "Players win less than they stake", target: 0.45 },
  { id: "moderate", label: "Moderate", note: "Near break-even, steady small wins", target: 0.9 },
  { id: "high", label: "High", note: "Players win often and profit", target: 1.45 },
  { id: "difficult", label: "Difficult", note: "Rare wins, big celebrations", target: 0.18 },
];

export function difficultyTarget(d: Difficulty): number {
  return DIFFICULTIES.find((x) => x.id === d)?.target ?? 0.9;
}

export const DEFAULT_SETTINGS: Settings = {
  open: { keno: false, wheel: false, drop: false },
  difficulty: { keno: "moderate", wheel: "moderate", drop: "moderate" },
  drawSeconds: {
    keno: GAME_META.keno.drawSeconds,
    wheel: GAME_META.wheel.drawSeconds,
    drop: GAME_META.drop.drawSeconds,
  },
};

export function kenoBaseMultiplier(picks: number, matches: number): number {
  if (picks === 3) {
    if (matches >= 3) return 25;
    if (matches === 2) return 3;
    if (matches === 1) return 1;
    return 0;
  }
  if (matches >= 4) return 150;
  if (matches === 3) return 8;
  if (matches === 2) return 2;
  return 0;
}

export function wheelMultiplier(color: string, digit: number, res: WheelResult): number {
  const hitColor = color === res.color;
  const hitDigit = digit === res.digit;
  if (hitColor && hitDigit) return 20;
  if (hitDigit) return 4;
  if (hitColor) return 1.8;
  return 0;
}

export function kenoTicketPayout(
  picks: number[],
  res: KenoResult,
  boosts: Record<string, number>,
  stake: number,
): { payout: number; detail: string } {
  const matched = picks.filter((n) => res.numbers.includes(n));
  const base = kenoBaseMultiplier(picks.length, matched.length);
  if (base <= 0) return { payout: 0, detail: matched.length ? `${matched.length} hit` : "no hit" };
  let boost = 1;
  for (const n of matched) boost = Math.max(boost, boosts[String(n)] ?? 1);
  const payout = Math.round(stake * base * boost);
  const label = `${matched.length}/${picks.length} hit${boost > 1 ? ` · ${boost}x lightning` : ""}`;
  return { payout, detail: label };
}

export function wheelTicketPayout(
  color: string,
  digit: number,
  res: WheelResult,
  stake: number,
): { payout: number; detail: string } {
  const mult = wheelMultiplier(color, digit, res);
  if (mult <= 0) return { payout: 0, detail: "miss" };
  const both = color === res.color && digit === res.digit;
  const label = both ? "Color + Digit" : digit === res.digit ? "Digit hit" : "Color hit";
  return { payout: Math.round(stake * mult), detail: label };
}

export function dropPot(totalStake: number): number {
  return Math.floor(totalStake / DROP_WINNERS);
}

export function dropTicketPayout(slot: number, winners: number[], pot: number): number {
  return winners.includes(slot) ? pot : 0;
}

export function payoutForTicket(t: Ticket, round: { game: GameId; result: RoundResult | null; boosts: Record<string, number>; totalStake: number }): { payout: number; detail: string } {
  if (!round.result) return { payout: 0, detail: "pending" };
  if (round.game === "keno") {
    return kenoTicketPayout(t.picks ?? [], round.result as KenoResult, round.boosts, t.stake);
  }
  if (round.game === "wheel") {
    return wheelTicketPayout(t.color ?? "", t.digit ?? -1, round.result as WheelResult, t.stake);
  }
  const res = round.result as DropResult;
  return {
    payout: dropTicketPayout(t.slot ?? -1, res.winners, dropPot(round.totalStake)),
    detail: res.winners.includes(t.slot ?? -1) ? "Last 3 standing" : "eliminated",
  };
}

/** Money returned to the room by a set of payouts (ratio helper). */
export function payoutRatio(payouts: number[], totalStake: number): number {
  if (totalStake <= 0) return 0;
  return payouts.reduce((a, b) => a + b, 0) / totalStake;
}

export function pickBest<T>(
  candidates: number,
  gen: () => T,
  score: (value: T) => number,
  target: number,
): T {
  let best: T | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (let i = 0; i < candidates; i += 1) {
    const candidate = gen();
    const gap = Math.abs(score(candidate) - target);
    if (gap < bestGap) {
      bestGap = gap;
      best = candidate;
    }
    if (gap < 0.001) break;
  }
  return (best as T) ?? gen();
}

export function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function sampleNumbers(pool: number, count: number): number[] {
  const all = Array.from({ length: pool }, (_, i) => i + 1);
  for (let i = all.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, count).sort((a, b) => a - b);
}

export function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function formatCoins(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function padDrawNo(n: number): string {
  return `#${String(n).padStart(4, "0")}`;
}
