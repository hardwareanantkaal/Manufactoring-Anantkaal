import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Stream } from "@/db/schema";
import { validateMessage } from "./fields";

export interface IngestResult {
  ok: boolean;
  stored: boolean;
  errors?: string[];
}

/** Validate a message and save it according to the stream's storage policy. Used by HTTP and MQTT. */
export async function ingest(stream: Stream, payload: unknown, deviceIdOverride?: string): Promise<IngestResult> {
  const v = validateMessage(payload, stream.fields, { strict: stream.strict, ignoreKeys: [stream.deviceIdKey] });
  if (!v.ok) return { ok: false, stored: false, errors: v.errors };

  const data = { ...v.data };
  let deviceId = deviceIdOverride ?? "";
  if (!deviceId && stream.deviceIdKey && data[stream.deviceIdKey] !== undefined) {
    deviceId = String(data[stream.deviceIdKey]);
  }
  if (stream.deviceIdKey) delete data[stream.deviceIdKey];
  deviceId = deviceId.slice(0, 120);
  const now = new Date();
  const policy = stream.storage;
  let stored = false;

  await db
    .insert(schema.latestValues)
    .values({ streamId: stream.id, deviceId, ts: now, data })
    .onConflictDoUpdate({
      target: [schema.latestValues.streamId, schema.latestValues.deviceId],
      set: { ts: now, data },
    });

  if (policy.mode === "all") {
    await db.insert(schema.datapoints).values({ streamId: stream.id, deviceId, ts: now, data });
    stored = true;
  } else if (policy.mode === "sample") {
    const since = new Date(now.getTime() - Math.max(1, policy.intervalSec) * 1000);
    const [recent] = await db
      .select({ id: schema.datapoints.id })
      .from(schema.datapoints)
      .where(and(eq(schema.datapoints.streamId, stream.id), eq(schema.datapoints.deviceId, deviceId), gt(schema.datapoints.ts, since)))
      .limit(1);
    if (!recent) {
      await db.insert(schema.datapoints).values({ streamId: stream.id, deviceId, ts: now, data });
      stored = true;
    }
  } else if (policy.mode === "average") {
    await db.insert(schema.rawPoints).values({ streamId: stream.id, deviceId, ts: now, data });
    stored = true;
  }

  await db
    .update(schema.streams)
    .set({ messageCount: sql`${schema.streams.messageCount} + 1`, lastMessageAt: now })
    .where(eq(schema.streams.id, stream.id));

  return { ok: true, stored };
}
