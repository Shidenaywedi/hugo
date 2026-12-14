import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "hugo_admin";

function password(): string {
  return process.env.ADMIN_PASSWORD || "hugo2026admin";
}

export function adminToken(): string {
  return crypto.createHmac("sha256", password()).update("hugo-admin-v1").digest("hex");
}

export function checkPassword(input: string): boolean {
  const expected = password();
  const a = Buffer.from(String(input ?? ""));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return store.get(ADMIN_COOKIE)?.value === adminToken();
}
