import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, json } from "@/lib/http";
import { getStream, type Ctx } from "@/lib/repo";
import { readHistory, readLatest } from "@/lib/history";

type P = Ctx<{ sid: string }>;

export const GET = admin(async (req, { params }: P) => {
  const { sid } = await params;
  await getStream(sid);
  const u = new URL(req.url).searchParams;
  if (u.get("latest") === "1") return json(await readLatest(sid));
  const rows = await readHistory(sid, {
    device: u.get("device"), from: u.get("from"), to: u.get("to"),
    limit: Number(u.get("limit") ?? 500), order: u.get("order") === "asc" ? "asc" : "desc",
  });
  if (u.get("format") === "csv") {
    const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r.data))));
    const esc = (v: unknown) => `"${String(typeof v === "object" && v !== null ? JSON.stringify(v) : v ?? "").replace(/"/g, '""')}"`;
    const lines = [["time", "device", "samples", ...keys].join(",")];
    for (const r of rows) lines.push([r.ts.toISOString(), r.deviceId, r.samples, ...keys.map((k) => r.data[k])].map(esc).join(","));
    return new Response(lines.join("\n"), { headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="data.csv"` } });
  }
  return json(rows);
});

/** Clear all stored data of a stream. */
export const DELETE = admin(async (_req, { params }: P) => {
  const { sid } = await params;
  await db.delete(schema.datapoints).where(eq(schema.datapoints.streamId, sid));
  await db.delete(schema.rawPoints).where(eq(schema.rawPoints.streamId, sid));
  await db.delete(schema.latestValues).where(eq(schema.latestValues.streamId, sid));
  await db.update(schema.streams).set({ messageCount: 0, lastMessageAt: null, aggregatedUntil: null }).where(eq(schema.streams.id, sid));
  return json({ ok: true });
});
