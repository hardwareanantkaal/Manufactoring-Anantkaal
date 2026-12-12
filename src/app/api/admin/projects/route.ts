import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, body, json, slugify, HttpError } from "@/lib/http";

export const GET = admin(async () => {
  const rows = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      slug: schema.projects.slug,
      description: schema.projects.description,
      color: schema.projects.color,
      createdAt: schema.projects.createdAt,
      firmwareCount: sql<number>`(select count(*)::int from firmwares f where f.project_id = projects.id)`,
      streamCount: sql<number>`(select count(*)::int from streams s where s.project_id = projects.id)`,
      flashedCount: sql<number>`(select count(*)::int from flash_logs l where l.project_id = projects.id and l.status = 'success')`,
      lastActivity: sql<string | null>`(select max(last_message_at) from streams s where s.project_id = projects.id)`,
    })
    .from(schema.projects)
    .orderBy(desc(schema.projects.createdAt));
  return json(rows);
});

export const POST = admin(async (req) => {
  const b = await body<{ name?: string; slug?: string; description?: string; color?: string }>(req);
  const name = (b.name ?? "").trim();
  if (!name) throw new HttpError(400, "Name is required");
  const slug = slugify(b.slug || name);
  if (!slug) throw new HttpError(400, "Slug must contain letters or numbers");
  try {
    const [p] = await db
      .insert(schema.projects)
      .values({ name, slug, description: b.description ?? "", color: b.color || "#2563eb" })
      .returning();
    return json(p, 201);
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") throw new HttpError(409, `A project with the URL name "${slug}" already exists`);
    throw e;
  }
});
