import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { db } from "@/lib/firebase";
import { tick } from "@/lib/engine";
import type { Round } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const game = String(body.game ?? "");
  if (!["keno", "wheel", "drop"].includes(game)) {
    return NextResponse.json({ error: "bad game" }, { status: 400 });
  }
  await tick();
  const liveSnap = await db().collection("meta").doc("live").get();
  const live = (liveSnap.data() ?? {}) as Record<string, number>;
  const roundNo = Number(live[game] ?? 0);
  if (!roundNo) return NextResponse.json({ error: "no round" }, { status: 400 });
  const ref = db().collection("rounds").doc(`${game}_${roundNo}`);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "no round" }, { status: 400 });
  const round = snap.data() as Round;
  if (round.status !== "betting") return NextResponse.json({ ok: true });
  const now = Date.now();
  const endsAt = Math.max(now + 500, Math.min(round.endsAt, now + 3000));
  await ref.update({ endsAt });
  return NextResponse.json({ ok: true, endsAt });
}
