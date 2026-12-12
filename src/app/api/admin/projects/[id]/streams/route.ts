import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, body, json } from "@/lib/http";
import { getProject, type Ctx } from "@/lib/repo";
import { normalizeStreamInput } from "@/lib/streams";

type P = Ctx<{ id: string }>;

export const GET = admin(async (_req, { params }: P) => {
  const { id } = await params;
  const rows = await db.select().from(schema.streams).where(eq(schema.streams.projectId, id)).orderBy(asc(schema.streams.createdAt));
  return json(rows);
});

export const POST = admin(async (req, { params }: P) => {
  const { id } = await params;
  const project = await getProject(id);
  const input = await normalizeStreamInput(await body(req), project, null);
  const [row] = await db.insert(schema.streams).values({ ...input, projectId: id } as typeof schema.streams.$inferInsert).returning();
  return json(row, 201);
});
