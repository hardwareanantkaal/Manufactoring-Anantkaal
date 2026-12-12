import { createHash, randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

export function hashKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export function generateKey() {
  const prefix = randomBytes(4).toString("hex");
  const secret = randomBytes(18).toString("base64url");
  const key = `ak_${prefix}_${secret}`;
  return { key, prefix: `ak_${prefix}`, keyHash: hashKey(key) };
}

/** Returns the project id the key belongs to, or null. */
export async function checkKey(key: string | null | undefined) {
  if (!key) return null;
  const [row] = await db
    .select({ id: schema.apiKeys.id, projectId: schema.apiKeys.projectId })
    .from(schema.apiKeys)
    .where(eq(schema.apiKeys.keyHash, hashKey(key)))
    .limit(1);
  if (!row) return null;
  db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.id)).catch(() => {});
  return row.projectId;
}
