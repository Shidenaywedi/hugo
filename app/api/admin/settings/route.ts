import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { db } from "@/lib/firebase";
import { getLiveRounds, getRecentDraws, getSettings, invalidateSettings, saveSettings } from "@/lib/engine";
import { DEFAULT_SETTINGS, DIFFICULTIES, GAME_ORDER } from "@/lib/games";
import type { Difficulty, GameId, Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [settings, rounds, recent, playersSnap] = await Promise.all([
    getSettings(),
    getLiveRounds(),
    getRecentDraws(),
    db().collection("players").orderBy("coins", "desc").limit(10).get(),
  ]);
  const players = playersSnap.docs.map((doc) => {
    const data = doc.data() as { name?: string; coins?: number; wins?: number; staked?: number };
    return {
      id: doc.id,
      name: data.name ?? "Guest",
      coins: data.coins ?? 0,
      wins: data.wins ?? 0,
      staked: data.staked ?? 0,
    };
  });
  return NextResponse.json(
    { settings, rounds, recent: recent.slice(0, 20), players, difficulties: DIFFICULTIES },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const current = await getSettings();
  const next: Settings = {
    open: { ...current.open },
    difficulty: { ...current.difficulty },
    drawSeconds: { ...current.drawSeconds },
  };

  if (body.action === "openAll" || body.action === "closeAll") {
    for (const game of GAME_ORDER) next.open[game] = body.action === "openAll";
  } else {
    const game = body.game as GameId;
    if (!GAME_ORDER.includes(game)) return NextResponse.json({ error: "bad game" }, { status: 400 });
    if (typeof body.open === "boolean") next.open[game] = body.open;
    if (typeof body.difficulty === "string") {
      const ok = DIFFICULTIES.some((d) => d.id === (body.difficulty as Difficulty));
      if (!ok) return NextResponse.json({ error: "bad difficulty" }, { status: 400 });
      next.difficulty[game] = body.difficulty as Difficulty;
    }
    if (typeof body.drawSeconds === "number") {
      const seconds = Math.min(180, Math.max(15, Math.round(body.drawSeconds)));
      next.drawSeconds[game] = seconds;
    }
  }

  await saveSettings(next);
  invalidateSettings();
  return NextResponse.json({ ok: true, settings: next });
}

export async function PUT() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await saveSettings(DEFAULT_SETTINGS);
  invalidateSettings();
  return NextResponse.json({ ok: true, settings: DEFAULT_SETTINGS });
}
