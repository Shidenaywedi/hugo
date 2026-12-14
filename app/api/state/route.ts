import { NextResponse } from "next/server";
import { getState } from "@/lib/engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const playerId = url.searchParams.get("p");
  if (!playerId) return NextResponse.json({ error: "missing player id" }, { status: 400 });
  try {
    const data = await getState(playerId, url.searchParams.get("n") ?? undefined);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("state error", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
