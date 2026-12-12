import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, json } from "@/lib/http";
import type { Ctx } from "@/lib/repo";

export const DELETE = admin(async (_req, { params }: Ctx<{ kid: string }>) => {
  const { kid } = await params;
  await db.delete(schema.apiKeys).where(eq(schema.apiKeys.id, kid));
  return json({ ok: true });
});
