import { and, desc, eq, gte, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, body, json, HttpError } from "@/lib/http";
import { getProject, type Ctx } from "@/lib/repo";

type P = Ctx<{ id: string }>;

export const GET = admin(async (req, { params }: P) => {
  const { id } = await params;
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim();
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 200) || 200, 5000);
  const where = [eq(schema.flashLogs.projectId, id)];
  if (q) where.push(or(ilike(schema.flashLogs.mac, `%${q}%`), ilike(schema.flashLogs.firmwareLabel, `%${q}%`), ilike(schema.flashLogs.status, `%${q}%`))!);
  const rows = await db.select().from(schema.flashLogs).where(and(...where)).orderBy(desc(schema.flashLogs.createdAt)).limit(limit);

  if (url.searchParams.get("format") === "csv") {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = ["time,mac,chip,firmware,status,duration_ms,captured"];
    for (const r of rows) lines.push([r.createdAt.toISOString(), r.mac, r.chip, r.firmwareLabel, r.status, r.durationMs, JSON.stringify(r.captured)].map(esc).join(","));
    return new Response(lines.join("\n"), {
      headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="flash-log.csv"` },
    });
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [stats] = await db
    .select({
      today: sql<number>`count(*) filter (where ${schema.flashLogs.createdAt} >= ${startOfDay})::int`,
      todayOk: sql<number>`count(*) filter (where ${schema.flashLogs.createdAt} >= ${startOfDay} and ${schema.flashLogs.status} = 'success')::int`,
      total: sql<number>`count(*)::int`,
      totalOk: sql<number>`count(*) filter (where ${schema.flashLogs.status} = 'success')::int`,
    })
    .from(schema.flashLogs)
    .where(and(eq(schema.flashLogs.projectId, id), gte(schema.flashLogs.createdAt, new Date(0))));
  return json({ rows, stats });
});

export const POST = admin(async (req, { params }: P) => {
  const { id } = await params;
  await getProject(id);
  const b = await body<{
    firmwareId?: string; firmwareLabel?: string; mac?: string; chip?: string; status?: string; durationMs?: number;
    testResults?: Record<string, unknown>[]; captured?: Record<string, string>; log?: string; operator?: string;
  }>(req);
  if (!["success", "failed", "test_failed"].includes(b.status ?? "")) throw new HttpError(400, "Invalid status");
  const [row] = await db
    .insert(schema.flashLogs)
    .values({
      projectId: id,
      firmwareId: b.firmwareId || null,
      firmwareLabel: b.firmwareLabel ?? "",
      mac: (b.mac ?? "").toUpperCase(),
      chip: b.chip ?? "",
      status: b.status!,
      durationMs: Math.round(b.durationMs ?? 0),
      testResults: b.testResults ?? [],
      captured: b.captured ?? {},
      log: (b.log ?? "").slice(-200_000),
      operator: b.operator ?? "",
    })
    .returning();
  return json(row, 201);
});
