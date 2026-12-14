import { NextResponse } from "next/server";
import { claimCoins } from "@/lib/engine";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await claimCoins(String(body.playerId ?? ""));
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    console.error("claim error", error);
    return NextResponse.json({ ok: false, error: "Claim failed." }, { status: 500 });
  }
}
