import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, json } from "@/lib/http";
import type { Ctx } from "@/lib/repo";

/** Latest value of every device in every stream of the project (polled by live views). */
export const GET = admin(async (_req, { params }: Ctx<{ id: string }>) => {
  const { id } = await params;
  const streams = await db
    .select({ id: schema.streams.id, name: schema.streams.name, lastMessageAt: schema.streams.lastMessageAt, messageCount: schema.streams.messageCount })
    .from(schema.streams)
    .where(eq(schema.streams.projectId, id));
  const latest = streams.length
    ? await db.select().from(schema.latestValues).where(inArray(schema.latestValues.streamId, streams.map((s) => s.id)))
    : [];
  return json({ now: new Date().toISOString(), streams, latest });
});
