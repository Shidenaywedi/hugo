import { NextResponse } from "next/server";
import { placeBet } from "@/lib/engine";
import type { GameId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await placeBet({
      playerId: String(body.playerId ?? ""),
      name: body.name ? String(body.name) : undefined,
      game: body.game as GameId,
      stake: Number(body.stake),
      picks: Array.isArray(body.picks) ? body.picks.map(Number) : undefined,
      color: body.color ? String(body.color) : undefined,
      digit: body.digit === undefined ? undefined : Number(body.digit),
      slot: body.slot === undefined ? undefined : Number(body.slot),
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    console.error("bet error", error);
    return NextResponse.json({ ok: false, error: "Bet failed." }, { status: 500 });
  }
}
