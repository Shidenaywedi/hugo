export type GameId = "keno" | "wheel" | "drop";
export type Difficulty = "low" | "moderate" | "high" | "difficult";

export interface Ticket {
  playerId: string;
  name: string;
  stake: number;
  picks?: number[];
  color?: string;
  digit?: number;
  slot?: number;
  payout: number;
  detail?: string;
}

export interface KenoResult {
  numbers: number[];
}

export interface WheelResult {
  color: string;
  digit: number;
}

export interface DropResult {
  order: number[];
  winners: number[];
}

export type RoundResult = KenoResult | WheelResult | DropResult;

export interface Round {
  game: GameId;
  roundNo: number;
  drawNo: number;
  status: "betting" | "drawn";
  startsAt: number;
  endsAt: number;
  revealSeconds: number;
  resolvedAt: number;
  boosts: Record<string, number>;
  tickets: Ticket[];
  totalStake: number;
  totalPaid: number;
  result: RoundResult | null;
}

export interface Settings {
  open: Record<GameId, boolean>;
  difficulty: Record<GameId, Difficulty>;
  drawSeconds: Record<GameId, number>;
}

export interface WinRecord {
  playerId: string;
  name: string;
  game: GameId;
  drawNo: number;
  payout: number;
  detail: string;
  at: number;
}

export interface PublicWin {
  name: string;
  payout: number;
  detail: string;
  game: GameId;
  drawNo: number;
}

export interface RecentDraw {
  game: GameId;
  drawNo: number;
  resolvedAt: number;
  result: RoundResult;
  totalStake: number;
  totalPaid: number;
  winners: PublicWin[];
}

export interface PlayerView {
  id: string;
  name: string;
  coins: number;
  wins: number;
  staked: number;
  claimedAt: number;
}

export interface StateResponse {
  serverNow: number;
  settings: Settings;
  player: PlayerView;
  rounds: Record<GameId, Round | null>;
  recent: Record<GameId, RecentDraw[]>;
  hall: PublicWin[];
  myWins: WinRecord[];
}
