import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TestStep } from "@/db/schema";
import { admin, body, json } from "@/lib/http";
import { getFirmware, type Ctx } from "@/lib/repo";

type P = Ctx<{ fid: string }>;

export const GET = admin(async (_req, { params }: P) => {
  const { fid } = await params;
  return json(await getFirmware(fid));
});

export const PATCH = admin(async (req, { params }: P) => {
  const { fid } = await params;
  const fw = await getFirmware(fid);
  const b = await body<{
    name?: string; version?: string; notes?: string; flashBaud?: number; monitorBaud?: number;
    eraseAll?: boolean; isDefault?: boolean; testSteps?: TestStep[];
  }>(req);
  const set: Partial<typeof schema.firmwares.$inferInsert> = {};
  if (b.name !== undefined) set.name = b.name;
  if (b.version !== undefined) set.version = b.version;
  if (b.notes !== undefined) set.notes = b.notes;
  if (b.flashBaud !== undefined) set.flashBaud = Number(b.flashBaud) || 921600;
  if (b.monitorBaud !== undefined) set.monitorBaud = Number(b.monitorBaud) || 115200;
  if (b.eraseAll !== undefined) set.eraseAll = Boolean(b.eraseAll);
  if (Array.isArray(b.testSteps)) set.testSteps = b.testSteps;
  if (b.isDefault !== undefined) {
    set.isDefault = Boolean(b.isDefault);
    if (b.isDefault) {
      await db.update(schema.firmwares).set({ isDefault: false })
        .where(and(eq(schema.firmwares.projectId, fw.projectId), ne(schema.firmwares.id, fid)));
    }
  }
  const [row] = await db.update(schema.firmwares).set(set).where(eq(schema.firmwares.id, fid)).returning();
  return json(row);
});

export const DELETE = admin(async (_req, { params }: P) => {
  const { fid } = await params;
  await db.delete(schema.firmwares).where(eq(schema.firmwares.id, fid));
  return json({ ok: true });
});
