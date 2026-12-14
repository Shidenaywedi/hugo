import { db } from "./firebase";
import {
  DEFAULT_SETTINGS,
  DROP_SLOTS,
  DROP_SLOT_PRICE,
  DROP_WINNERS,
  GAME_META,
  GAME_ORDER,
  KENO_DRAWS,
  KENO_POOL,
  START_COINS,
  difficultyTarget,
  kenoTicketPayout,
  payoutForTicket,
  payoutRatio,
  pickBest,
  randomInt,
  sampleNumbers,
  shuffle,
  wheelTicketPayout,
  wheelMultiplier,
} from "./games";
import type {
  Difficulty,
  DropResult,
  GameId,
  KenoResult,
  PlayerView,
  PublicWin,
  RecentDraw,
  Round,
  RoundResult,
  Settings,
  StateResponse,
  Ticket,
  WheelResult,
  WinRecord,
} from "./types";

const roundDoc = (game: GameId, roundNo: number) => `${game}_${roundNo}`;
const roundRef = (game: GameId, roundNo: number) =>
  db().collection("rounds").doc(roundDoc(game, roundNo));
const liveRef = () => db().collection("meta").doc("live");
const countersRef = () => db().collection("meta").doc("counters");
const settingsRef = () => db().collection("meta").doc("settings");

let settingsCache: { at: number; value: Settings } | null = null;
const SETTINGS_TTL = 2000;

export function invalidateSettings() {
  settingsCache = null;
}

export async function getSettings(): Promise<Settings> {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL) return settingsCache.value;
  const snap = await settingsRef().get();
  const data = (snap.data() ?? {}) as Partial<Settings>;
  const value: Settings = {
    open: { ...DEFAULT_SETTINGS.open, ...(data.open ?? {}) },
    difficulty: { ...DEFAULT_SETTINGS.difficulty, ...(data.difficulty ?? {}) },
    drawSeconds: { ...DEFAULT_SETTINGS.drawSeconds, ...(data.drawSeconds ?? {}) },
  };
  settingsCache = { at: Date.now(), value };
  return value;
}

export async function saveSettings(next: Settings) {
  await settingsRef().set(next, { merge: true });
  invalidateSettings();
}

export function sanitizeName(name: string | undefined, fallback = "Guest"): string {
  const clean = (name ?? "").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16);
  return clean || fallback;
}

export async function ensurePlayer(playerId: string, nameHint?: string) {
  const ref = db().collection("players").doc(playerId);
  const snap = await ref.get();
  const now = Date.now();
  if (!snap.exists) {
    const player: PlayerView & { history: WinRecord[]; createdAt: number } = {
      id: playerId,
      name: sanitizeName(nameHint),
      coins: START_COINS,
      wins: 0,
      staked: 0,
      claimedAt: 0,
      history: [],
      createdAt: now,
    };
    await ref.set(player);
    return player;
  }
  const data = snap.data() as PlayerView & { history?: WinRecord[] };
  const name = sanitizeName(nameHint, data.name || "Guest");
  if (nameHint && name !== data.name) {
    await ref.update({ name });
    data.name = name;
  }
  if (!Array.isArray(data.history)) data.history = [];
  return data;
}

function buildBoosts(): Record<string, number> {
  const numbers = sampleNumbers(KENO_POOL, 2);
  const boosts: Record<string, number> = {};
  for (const n of numbers) boosts[String(n)] = Math.random() < 0.68 ? 3 : 5;
  return boosts;
}

function generateResult(
  game: GameId,
  tickets: Ticket[],
  boosts: Record<string, number>,
  difficulty: Difficulty,
  totalStake: number,
): RoundResult {
  const target = difficultyTarget(difficulty);

  if (game === "keno") {
    // Pure random draw: a ticket wins only when all its picks are drawn.
    const numbers = sampleNumbers(KENO_POOL, KENO_DRAWS);
    return { numbers } as KenoResult;
  }

  if (game === "wheel") {
    const colors = ["red", "gold", "blue", "green"];
    const score = (res: WheelResult) =>
      payoutRatio(
        tickets.map((t) => wheelTicketPayout(t.color ?? "", t.digit ?? -1, res, t.stake).payout),
        totalStake,
      );
    const gen = (): WheelResult => ({ color: colors[randomInt(0, 3)], digit: randomInt(0, 9) });
    return pickBest(80, gen, score, target);
  }

  // Elimination drop: pick the survivors, then the elimination order.
  const bought = new Map<number, boolean>();
  for (const t of tickets) if (typeof t.slot === "number") bought.set(t.slot, true);
  const playerSlots = [...bought.keys()];
  const emptySlots: number[] = [];
  for (let s = 1; s <= DROP_SLOTS; s += 1) if (!bought.has(s)) emptySlots.push(s);

  let playerSurvivors = 0;
  if (playerSlots.length > 0) {
    if (difficulty === "high") playerSurvivors = Math.min(DROP_WINNERS, playerSlots.length, Math.random() < 0.45 ? 3 : 2);
    else if (difficulty === "moderate") playerSurvivors = Math.min(1, playerSlots.length);
    else playerSurvivors = 0;
  }

  const winners: number[] = shuffle(playerSlots).slice(0, playerSurvivors);
  const filler = shuffle(emptySlots);
  while (winners.length < DROP_WINNERS && filler.length) winners.push(filler.pop() as number);
  const remaining = emptySlots.filter((s) => !winners.includes(s));
  const order = [...shuffle([...playerSlots.filter((s) => !winners.includes(s)), ...remaining]), ...shuffle(winners)];
  return { order, winners: shuffle(winners) } as DropResult;
}

async function createRound(
  game: GameId,
  settings: Settings,
  roundNo: number,
  startsAt: number,
): Promise<void> {
  const drawSeconds = settings.drawSeconds[game] ?? GAME_META[game].drawSeconds;
  await db().runTransaction(async (tx) => {
    const ref = roundRef(game, roundNo);
    const snap = await tx.get(ref);
    if (snap.exists) return;
    const round: Round = {
      game,
      roundNo,
      drawNo: 0,
      status: "betting",
      startsAt,
      endsAt: startsAt + drawSeconds * 1000,
      revealSeconds: GAME_META[game].revealSeconds,
      resolvedAt: 0,
      boosts: game === "keno" ? buildBoosts() : {},
      tickets: [],
      totalStake: 0,
      totalPaid: 0,
      result: null,
    };
    tx.set(ref, round);
    tx.set(liveRef(), { [game]: roundNo }, { merge: true });
  });
}

async function resolveRound(
  game: GameId,
  roundNo: number,
  settings: Settings,
  now: number,
): Promise<void> {
  const ref = roundRef(game, roundNo);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const round = snap.data() as Round;
    if (round.status !== "betting") return;

    const counterSnap = await tx.get(countersRef());
    const counters = counterSnap.data() ?? {};
    const drawNo = Number(counters.drawNo ?? 0) + 1;

    const tickets = round.tickets ?? [];
    const ids = [...new Set(tickets.map((t) => t.playerId))];
    const playerRefs = ids.map((id) => db().collection("players").doc(id));
    const playerSnaps = playerRefs.length ? await tx.getAll(...playerRefs) : [];

    const target = settings.difficulty[game] ?? "moderate";
    const result = generateResult(game, tickets, round.boosts, target, round.totalStake);
    const pot = Math.floor(round.totalStake / DROP_WINNERS);

    let totalPaid = 0;
    const paidBy = new Map<string, number>();
    const wins: WinRecord[] = [];
    const settled: Ticket[] = [];

    for (const ticket of tickets) {
      let payout = 0;
      let detail = "";
      if (game === "keno") {
        const r = kenoTicketPayout(ticket.picks ?? [], result as KenoResult, round.boosts, ticket.stake);
        payout = r.payout;
        detail = r.detail;
      } else if (game === "wheel") {
        const r = wheelTicketPayout(
          ticket.color ?? "",
          ticket.digit ?? -1,
          result as WheelResult,
          ticket.stake,
        );
        payout = r.payout;
        detail = r.detail;
      } else {
        const res = result as DropResult;
        const survived = res.winners.includes(ticket.slot ?? -1);
        payout = survived ? pot : 0;
        detail = survived ? "Last 3 standing" : "eliminated";
      }
      settled.push({ ...ticket, payout, detail });
      if (payout > 0) {
        totalPaid += payout;
        paidBy.set(ticket.playerId, (paidBy.get(ticket.playerId) ?? 0) + payout);
        wins.push({
          playerId: ticket.playerId,
          name: ticket.name,
          game,
          drawNo,
          payout,
          detail,
          at: now,
        });
      }
    }

    tx.set(
      ref,
      {
        status: "drawn",
        drawNo,
        result,
        tickets: settled,
        totalPaid,
        resolvedAt: now,
      },
      { merge: true },
    );
    tx.set(countersRef(), { drawNo }, { merge: true });

    playerSnaps.forEach((playerSnap, index) => {
      if (!playerSnap.exists) return;
      const data = playerSnap.data() as PlayerView & { history?: WinRecord[] };
      const paid = paidBy.get(ids[index]) ?? 0;
      const myWins = wins.filter((w) => w.playerId === ids[index]);
      const history = [...(data.history ?? []), ...myWins].slice(-20);
      tx.update(playerRefs[index], {
        coins: (data.coins ?? 0) + paid,
        wins: (data.wins ?? 0) + myWins.length,
        history,
      });
    });

    wins.forEach((win, index) => {
      tx.set(db().collection("wins").doc(`${game}_${drawNo}_${index}`), win);
    });

    const nextNo = roundNo + 1;
    const drawSeconds = settings.drawSeconds[game] ?? GAME_META[game].drawSeconds;
    const startsAt = now + round.revealSeconds * 1000;
    tx.set(roundRef(game, nextNo), {
      game,
      roundNo: nextNo,
      drawNo: 0,
      status: "betting",
      startsAt,
      endsAt: startsAt + drawSeconds * 1000,
      revealSeconds: round.revealSeconds,
      resolvedAt: 0,
      boosts: game === "keno" ? buildBoosts() : {},
      tickets: [],
      totalStake: 0,
      totalPaid: 0,
      result: null,
    } satisfies Round);
    tx.set(liveRef(), { [game]: nextNo }, { merge: true });
  });
}

export async function tickGame(game: GameId, settings: Settings, now: number): Promise<void> {
  const liveSnap = await liveRef().get();
  const live = (liveSnap.data() ?? {}) as Record<string, number>;
  const roundNo = Number(live[game] ?? 0);
  if (!roundNo) {
    await createRound(game, settings, 1, now);
    return;
  }
  const snap = await roundRef(game, roundNo).get();
  if (!snap.exists) {
    await createRound(game, settings, roundNo, now);
    return;
  }
  const round = snap.data() as Round;
  if (round.status === "betting" && now >= round.endsAt) {
    await resolveRound(game, roundNo, settings, now);
    return;
  }
  if (round.status === "drawn" && now >= round.resolvedAt) {
    const next = await roundRef(game, roundNo + 1).get();
    if (!next.exists) {
      await createRound(game, settings, roundNo + 1, round.resolvedAt + round.revealSeconds * 1000);
    }
  }
}

let lastCleanup = 0;

async function cleanupOldDraws(): Promise<void> {
  if (Date.now() - lastCleanup < 30000) return;
  lastCleanup = Date.now();
  try {
    const liveSnap = await liveRef().get();
    const live = (liveSnap.data() ?? {}) as Record<string, number>;
    const roundsSnap = await db().collection("rounds").get();
    const roundsByGame: Record<string, any[]> = { keno: [], wheel: [], drop: [] };
    for (const doc of roundsSnap.docs) {
      const r = doc.data() as Round;
      if (!roundsByGame[r.game]) roundsByGame[r.game] = [];
      roundsByGame[r.game].push({ doc, round: r });
    }
    const winsSnap = await db().collection("wins").get();
    const winDocs = winsSnap.docs;
    for (const game of GAME_ORDER) {
      const currentNo = Number(live[game] ?? 0);
      const keepRounds = new Set([currentNo, currentNo - 1, currentNo - 2]);
      const keptDrawNos = new Set<number>();
      for (const { round } of roundsByGame[game] ?? []) {
        if (keepRounds.has(round.roundNo)) keptDrawNos.add(round.drawNo);
      }
      for (const { doc, round } of roundsByGame[game] ?? []) {
        if (keepRounds.has(round.roundNo)) continue;
        await doc.ref.delete();
        if (round.drawNo) {
          for (const w of winDocs) {
            const wd = w.data() as WinRecord;
            if (wd.game === game && wd.drawNo === round.drawNo) await w.ref.delete();
          }
        }
      }
    }
  } catch (error) {
    console.error("cleanup failed", error);
  }
}

export async function tick(): Promise<void> {
  const settings = await getSettings();
  const now = Date.now();
  await Promise.all(
    GAME_ORDER.map((game) =>
      tickGame(game, settings, now).catch((error) => {
        console.error("tick failed", game, error);
      }),
    ),
  );
  await cleanupOldDraws().catch((error) => console.error("cleanup failed", error));
}

export async function getLiveRounds(): Promise<Record<GameId, Round | null>> {
  const liveSnap = await liveRef().get();
  const live = (liveSnap.data() ?? {}) as Record<string, number>;
  const out = {} as Record<GameId, Round | null>;
  await Promise.all(
    GAME_ORDER.map(async (game) => {
      const roundNo = Number(live[game] ?? 0);
      if (!roundNo) {
        out[game] = null;
        return;
      }
      const snap = await roundRef(game, roundNo).get();
      out[game] = snap.exists ? (snap.data() as Round) : null;
    }),
  );
  return out;
}

function publicWin(win: WinRecord): PublicWin {
  return {
    name: win.name,
    payout: win.payout,
    detail: win.detail,
    game: win.game,
    drawNo: win.drawNo,
  };
}

let recentCache: { at: number; value: RecentDraw[] } | null = null;

export async function getRecentDraws(): Promise<RecentDraw[]> {
  if (recentCache && Date.now() - recentCache.at < 1500) return recentCache.value;
  const snap = await db().collection("rounds").orderBy("resolvedAt", "desc").limit(50).get();
  const draws: RecentDraw[] = [];
  for (const doc of snap.docs) {
    const round = doc.data() as Round;
    if (round.status !== "drawn" || !round.result) continue;
    const wins = (round.tickets ?? [])
      .filter((t) => t.payout > 0)
      .sort((a, b) => b.payout - a.payout)
      .slice(0, 5)
      .map((t) => ({
        name: t.name,
        payout: t.payout,
        detail: t.detail ?? "",
        game: round.game,
        drawNo: round.drawNo,
      }));
    draws.push({
      game: round.game,
      drawNo: round.drawNo,
      resolvedAt: round.resolvedAt,
      result: round.result,
      totalStake: round.totalStake,
      totalPaid: round.totalPaid,
      winners: wins,
    });
  }
  recentCache = { at: Date.now(), value: draws };
  return draws;
}

let hallCache: { at: number; value: PublicWin[] } | null = null;

async function getHall(): Promise<PublicWin[]> {
  if (hallCache && Date.now() - hallCache.at < 3000) return hallCache.value;
  const snap = await db().collection("wins").orderBy("at", "desc").limit(12).get();
  const value = snap.docs.map((doc) => publicWin(doc.data() as WinRecord));
  hallCache = { at: Date.now(), value };
  return value;
}

export function publicRound(round: Round | null, playerId: string): Round | null {
  if (!round) return null;
  if (round.status === "drawn") return round;
  return {
    ...round,
    tickets: (round.tickets ?? []).map((ticket) =>
      ticket.playerId === playerId
        ? ticket
        : { ...ticket, picks: undefined, color: undefined, digit: undefined },
    ),
  };
}

export async function placeBet(input: {
  playerId: string;
  name?: string;
  game: GameId;
  stake: number;
  picks?: number[];
  color?: string;
  digit?: number;
  slot?: number;
}): Promise<{ ok: boolean; error?: string; coins?: number }> {
  const settings = await getSettings();
  const playerId = input.playerId;
  if (!playerId) return { ok: false, error: "No player id." };
  if (!settings.open[input.game]) return { ok: false, error: "This game is closed right now." };

  const player = await ensurePlayer(playerId, input.name);
  const liveSnap = await liveRef().get();
  const live = (liveSnap.data() ?? {}) as Record<string, number>;
  const roundNo = Number(live[input.game] ?? 0);
  if (!roundNo) return { ok: false, error: "No round is open yet." };

  let bet = Math.round(Number(input.stake) || 0);
  if (input.game === "drop") bet = DROP_SLOT_PRICE;
  if (!Number.isFinite(bet) || bet <= 0) return { ok: false, error: "Bad stake." };

  // Validate the selection before the transaction.
  if (input.game === "keno") {
    const picks = (input.picks ?? []).map((n) => Math.round(Number(n)));
    if (picks.length !== 3 && picks.length !== 4) return { ok: false, error: "Pick 3 or 4 numbers." };
    if (new Set(picks).size !== picks.length) return { ok: false, error: "Numbers must be unique." };
    if (picks.some((n) => n < 1 || n > KENO_POOL)) return { ok: false, error: "Numbers must be 1 to 20." };
    input.picks = picks;
  } else if (input.game === "wheel") {
    const colors = ["red", "gold", "blue", "green"];
    if (!colors.includes(input.color ?? "")) return { ok: false, error: "Pick a color." };
    if (!Number.isInteger(input.digit) || (input.digit ?? -1) < 0 || (input.digit ?? 10) > 9)
      return { ok: false, error: "Pick a digit 0 to 9." };
  } else if (input.game === "drop") {
    if (!Number.isInteger(input.slot) || (input.slot ?? 0) < 1 || (input.slot ?? 0) > DROP_SLOTS)
      return { ok: false, error: "Pick a slot 1 to 100." };
  }

  const ref = roundRef(input.game, roundNo);
  const playerRef = db().collection("players").doc(playerId);
  const now = Date.now();
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { ok: false, error: "Round closed." };
    const round = snap.data() as Round;
    if (round.status !== "betting" || now < round.startsAt || now >= round.endsAt)
      return { ok: false, error: "Betting is closed for this round." };
    const freshPlayer = await tx.get(playerRef);
    const data = (freshPlayer.data() ?? player) as PlayerView & { history?: WinRecord[] };
    if ((data.coins ?? 0) < bet) return { ok: false, error: "Not enough coins." };
    if (input.game === "drop" && round.tickets.some((t) => t.slot === input.slot))
      return { ok: false, error: "That slot is taken." };

    const ticket: Ticket = {
      playerId,
      name: sanitizeName(input.name, data.name || "Guest"),
      stake: bet,
      payout: 0,
    };
    if (input.picks) ticket.picks = input.picks;
    if (input.color) ticket.color = input.color;
    if (typeof input.digit === "number") ticket.digit = input.digit;
    if (typeof input.slot === "number") ticket.slot = input.slot;
    tx.update(ref, {
      tickets: [...round.tickets, ticket],
      totalStake: round.totalStake + bet,
    });
    tx.update(playerRef, {
      coins: (data.coins ?? 0) - bet,
      staked: (data.staked ?? 0) + bet,
      name: ticket.name,
    });
    return { ok: true, coins: (data.coins ?? 0) - bet };
  });
  return result;
}

export async function claimCoins(playerId: string): Promise<{ ok: boolean; error?: string; coins?: number }> {
  if (!playerId) return { ok: false, error: "No player id." };
  const ref = db().collection("players").doc(playerId);
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { ok: false, error: "Player not found." };
    const data = snap.data() as PlayerView;
    if ((data.coins ?? 0) >= 100) return { ok: false, error: "You still have coins." };
    if (now - (data.claimedAt ?? 0) < 60_000) return { ok: false, error: "Wait a moment." };
    tx.update(ref, { coins: (data.coins ?? 0) + 500, claimedAt: now });
    return { ok: true, coins: (data.coins ?? 0) + 500 };
  });
}

export async function getState(playerId: string, name?: string): Promise<StateResponse> {
  await tick();
  const [settings, playerRaw, rounds, recent, hall] = await Promise.all([
    getSettings(),
    ensurePlayer(playerId, name),
    getLiveRounds(),
    getRecentDraws(),
    getHall(),
  ]);

  const grouped: Record<GameId, RecentDraw[]> = { keno: [], wheel: [], drop: [] };
  for (const draw of recent) {
    if (grouped[draw.game] && grouped[draw.game].length < 12) grouped[draw.game].push(draw);
  }

  const viewRounds = {} as Record<GameId, Round | null>;
  for (const game of GAME_ORDER) viewRounds[game] = publicRound(rounds[game], playerId);

  const history = (playerRaw as PlayerView & { history?: WinRecord[] }).history ?? [];

  return {
    serverNow: Date.now(),
    settings,
    player: {
      id: playerId,
      name: playerRaw.name,
      coins: playerRaw.coins ?? 0,
      wins: playerRaw.wins ?? 0,
      staked: playerRaw.staked ?? 0,
      claimedAt: playerRaw.claimedAt ?? 0,
    },
    rounds: viewRounds,
    recent: grouped,
    hall,
    myWins: history.slice().reverse(),
  };
}
