import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, body, json } from "@/lib/http";
import { getProject, type Ctx } from "@/lib/repo";
import { generateKey } from "@/lib/apikeys";

type P = Ctx<{ id: string }>;

export const GET = admin(async (_req, { params }: P) => {
  const { id } = await params;
  const rows = await db
    .select({ id: schema.apiKeys.id, name: schema.apiKeys.name, prefix: schema.apiKeys.prefix, lastUsedAt: schema.apiKeys.lastUsedAt, createdAt: schema.apiKeys.createdAt })
    .from(schema.apiKeys)
    .where(eq(schema.apiKeys.projectId, id))
    .orderBy(desc(schema.apiKeys.createdAt));
  return json(rows);
});

export const POST = admin(async (req, { params }: P) => {
  const { id } = await params;
  await getProject(id);
  const b = await body<{ name?: string }>(req);
  const k = generateKey();
  const [row] = await db
    .insert(schema.apiKeys)
    .values({ projectId: id, name: b.name?.trim() || "Device key", prefix: k.prefix, keyHash: k.keyHash })
    .returning({ id: schema.apiKeys.id, name: schema.apiKeys.name, prefix: schema.apiKeys.prefix, createdAt: schema.apiKeys.createdAt });
  return json({ ...row, key: k.key }, 201);
});
