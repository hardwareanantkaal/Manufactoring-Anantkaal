import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Dashboard } from "@/db/schema";
import { admin, body, json, slugify, HttpError } from "@/lib/http";
import { getProject, type Ctx } from "@/lib/repo";

type P = Ctx<{ id: string }>;

export const GET = admin(async (_req, { params }: P) => {
  const { id } = await params;
  return json(await getProject(id));
});

export const PATCH = admin(async (req, { params }: P) => {
  const { id } = await params;
  await getProject(id);
  const b = await body<{ name?: string; slug?: string; description?: string; color?: string; dashboard?: Dashboard }>(req);
  const set: Partial<typeof schema.projects.$inferInsert> = { updatedAt: new Date() };
  if (b.name !== undefined) set.name = b.name.trim() || "Untitled";
  if (b.slug !== undefined) {
    const s = slugify(b.slug);
    if (!s) throw new HttpError(400, "Invalid URL name");
    set.slug = s;
  }
  if (b.description !== undefined) set.description = b.description;
  if (b.color !== undefined) set.color = b.color;
  if (b.dashboard !== undefined) {
    if (!Array.isArray(b.dashboard.widgets) || !Array.isArray(b.dashboard.layout)) throw new HttpError(400, "Invalid dashboard");
    set.dashboard = b.dashboard;
  }
  try {
    const [p] = await db.update(schema.projects).set(set).where(eq(schema.projects.id, id)).returning();
    return json(p);
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") throw new HttpError(409, "That URL name is already used");
    throw e;
  }
});

export const DELETE = admin(async (_req, { params }: P) => {
  const { id } = await params;
  await db.delete(schema.projects).where(eq(schema.projects.id, id));
  return json({ ok: true });
});
