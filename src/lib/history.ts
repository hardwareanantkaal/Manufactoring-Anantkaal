import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/db";

export interface HistoryQuery {
  device?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  order?: "asc" | "desc";
}

export async function readHistory(streamId: string, q: HistoryQuery) {
  const where = [eq(schema.datapoints.streamId, streamId)];
  if (q.device) where.push(eq(schema.datapoints.deviceId, q.device));
  if (q.from) where.push(gte(schema.datapoints.ts, new Date(q.from)));
  if (q.to) where.push(lte(schema.datapoints.ts, new Date(q.to)));
  const limit = Math.min(Math.max(q.limit ?? 100, 1), 10000);
  return db
    .select({ ts: schema.datapoints.ts, deviceId: schema.datapoints.deviceId, data: schema.datapoints.data, samples: schema.datapoints.samples })
    .from(schema.datapoints)
    .where(and(...where))
    .orderBy(q.order === "asc" ? asc(schema.datapoints.ts) : desc(schema.datapoints.ts))
    .limit(limit);
}

export async function readLatest(streamId: string) {
  return db
    .select({ deviceId: schema.latestValues.deviceId, ts: schema.latestValues.ts, data: schema.latestValues.data })
    .from(schema.latestValues)
    .where(eq(schema.latestValues.streamId, streamId))
    .orderBy(desc(schema.latestValues.ts));
}
