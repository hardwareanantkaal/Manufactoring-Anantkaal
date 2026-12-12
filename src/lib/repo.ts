import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError } from "./http";

export type Ctx<P> = { params: Promise<P> };

export async function getProject(id: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, id)).limit(1);
  if (!p) throw new HttpError(404, "Project not found");
  return p;
}

export async function getStream(id: string) {
  const [s] = await db.select().from(schema.streams).where(eq(schema.streams.id, id)).limit(1);
  if (!s) throw new HttpError(404, "Stream not found");
  return s;
}

export async function getFirmware(id: string) {
  const [f] = await db.select().from(schema.firmwares).where(eq(schema.firmwares.id, id)).limit(1);
  if (!f) throw new HttpError(404, "Firmware not found");
  return f;
}

export function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

export async function listFirmwares(projectId: string) {
  const fws = await db.select().from(schema.firmwares).where(eq(schema.firmwares.projectId, projectId)).orderBy(desc(schema.firmwares.createdAt));
  const files = fws.length
    ? await db
        .select({
          id: schema.firmwareFiles.id, firmwareId: schema.firmwareFiles.firmwareId, filename: schema.firmwareFiles.filename,
          offset: schema.firmwareFiles.offset, size: schema.firmwareFiles.size, sha256: schema.firmwareFiles.sha256,
        })
        .from(schema.firmwareFiles)
        .where(inArray(schema.firmwareFiles.firmwareId, fws.map((f) => f.id)))
    : [];
  return fws.map((f) => ({ ...f, files: files.filter((x) => x.firmwareId === f.id).sort((a, b) => a.offset - b.offset) }));
}
