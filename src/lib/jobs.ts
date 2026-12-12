import { and, eq, lt, sql } from "drizzle-orm";
import { db, pool, schema } from "@/db";

/** Turn raw messages into one averaged row per device per interval (average mode). */
export async function runAggregation() {
  const list = await db.select().from(schema.streams).where(eq(schema.streams.enabled, true));
  for (const s of list) {
    if (s.storage.mode !== "average") continue;
    const interval = Math.max(10, s.storage.intervalSec || 300);
    const untilSec = Math.floor(Date.now() / 1000 / interval) * interval;
    const until = new Date(untilSec * 1000);
    if (s.aggregatedUntil && s.aggregatedUntil >= until) continue;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `WITH r AS (
           SELECT device_id, to_timestamp(floor(extract(epoch from ts) / $2) * $2) AS bucket, data, ts
           FROM raw_points WHERE stream_id = $1 AND ts < $3
         ),
         nums AS (
           SELECT device_id, bucket, kv.key, avg((kv.value)::text::numeric) AS v
           FROM r, jsonb_each(r.data) kv
           WHERE jsonb_typeof(kv.value) = 'number'
           GROUP BY 1, 2, 3
         ),
         lasts AS (
           SELECT DISTINCT ON (device_id, bucket) device_id, bucket, data
           FROM r ORDER BY device_id, bucket, ts DESC
         ),
         cnt AS (SELECT device_id, bucket, count(*)::int AS c FROM r GROUP BY 1, 2)
         INSERT INTO datapoints (stream_id, device_id, ts, data, samples)
         SELECT $1, l.device_id, l.bucket,
                l.data || COALESCE((SELECT jsonb_object_agg(n.key, round(n.v, 4)) FROM nums n
                                    WHERE n.device_id = l.device_id AND n.bucket = l.bucket), '{}'::jsonb),
                c.c
         FROM lasts l JOIN cnt c USING (device_id, bucket)`,
        [s.id, interval, until],
      );
      await client.query("DELETE FROM raw_points WHERE stream_id = $1 AND ts < $2", [s.id, until]);
      await client.query("UPDATE streams SET aggregated_until = $2 WHERE id = $1", [s.id, until]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      console.error("aggregation failed for stream", s.id, e);
    } finally {
      client.release();
    }
  }
}

/** Delete history older than each stream's retention. */
export async function runRetention() {
  const list = await db.select().from(schema.streams);
  for (const s of list) {
    const days = s.storage.retentionDays;
    if (!days || days <= 0) continue;
    const cutoff = new Date(Date.now() - days * 86400_000);
    await db.delete(schema.datapoints).where(and(eq(schema.datapoints.streamId, s.id), lt(schema.datapoints.ts, cutoff)));
  }
  // Raw points should never be older than a day; clean up anything left behind.
  await db.delete(schema.rawPoints).where(lt(schema.rawPoints.ts, sql`now() - interval '2 days'`));
}
