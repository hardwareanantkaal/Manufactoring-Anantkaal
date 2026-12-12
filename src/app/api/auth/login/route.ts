import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/session";

function same(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function POST(req: Request) {
  const { email = "", password = "" } = await req.json().catch(() => ({}));
  const okEmail = same(String(email).trim().toLowerCase(), (process.env.ADMIN_EMAIL ?? "").toLowerCase());
  const okPass = same(String(password), process.env.ADMIN_PASSWORD ?? "");
  if (!okEmail || !okPass || !process.env.ADMIN_PASSWORD) {
    return NextResponse.json({ error: "Wrong email or password" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(String(email)), sessionCookieOptions);
  return res;
}
