import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { FieldDef, FieldType, Project, StoragePolicy, Stream } from "@/db/schema";
import { HttpError, slugify } from "./http";

const TYPES: FieldType[] = ["number", "integer", "string", "boolean", "object", "array"];
const MODES: StoragePolicy["mode"][] = ["all", "average", "sample", "latest"];

/** Clean and check the stream form sent by the panel. */
export async function normalizeStreamInput(b: Record<string, unknown>, project: Project, existing: Stream | null) {
  const source = (b.source ?? existing?.source ?? "http") as string;
  if (!["http", "mqtt"].includes(source)) throw new HttpError(400, "Source must be http or mqtt");
  const name = String(b.name ?? existing?.name ?? "").trim();
  if (!name) throw new HttpError(400, "Name is required");

  const out: Partial<typeof schema.streams.$inferInsert> = { name, source, updatedAt: new Date() };

  if (source === "http") {
    const path = slugify(String(b.path ?? existing?.path ?? name));
    if (!path || path === "latest") throw new HttpError(400, "Invalid endpoint path");
    const clash = await db
      .select({ id: schema.streams.id })
      .from(schema.streams)
      .where(and(eq(schema.streams.projectId, project.id), eq(schema.streams.source, "http"), eq(schema.streams.path, path), ne(schema.streams.id, existing?.id ?? "00000000-0000-0000-0000-000000000000")))
      .limit(1);
    if (clash.length) throw new HttpError(409, `Endpoint "/${path}" already exists in this project`);
    out.path = path;
    out.topic = "";
  } else {
    const topic = String(b.topic ?? existing?.topic ?? "").trim();
    if (!topic || /\s/.test(topic) || topic.startsWith("/")) throw new HttpError(400, "Enter a valid MQTT topic, e.g. anantkaal/my-project/{device}/data");
    out.topic = topic;
    out.path = "";
  }

  if (b.description !== undefined) out.description = String(b.description);
  if (b.fields !== undefined) {
    if (!Array.isArray(b.fields)) throw new HttpError(400, "Fields must be a list");
    const seen = new Set<string>();
    out.fields = (b.fields as FieldDef[]).map((f) => {
      const key = String(f.key ?? "").trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new HttpError(400, `Invalid field name "${key}" (letters, numbers, _)`);
      if (seen.has(key)) throw new HttpError(400, `Field "${key}" is listed twice`);
      seen.add(key);
      if (!TYPES.includes(f.type)) throw new HttpError(400, `Invalid type for "${key}"`);
      const clean: FieldDef = { key, type: f.type, required: Boolean(f.required) };
      if (f.unit) clean.unit = String(f.unit);
      if (f.description) clean.description = String(f.description);
      if (f.min !== undefined && f.min !== null && String(f.min) !== "") clean.min = Number(f.min);
      if (f.max !== undefined && f.max !== null && String(f.max) !== "") clean.max = Number(f.max);
      return clean;
    });
  }
  if (b.strict !== undefined) out.strict = Boolean(b.strict);
  if (b.deviceIdKey !== undefined) out.deviceIdKey = String(b.deviceIdKey).trim();
  if (b.requireKey !== undefined) out.requireKey = Boolean(b.requireKey);
  if (b.allowRead !== undefined) out.allowRead = Boolean(b.allowRead);
  if (b.enabled !== undefined) out.enabled = Boolean(b.enabled);
  if (b.storage !== undefined) {
    const s = b.storage as StoragePolicy;
    if (!MODES.includes(s.mode)) throw new HttpError(400, "Invalid storage mode");
    out.storage = {
      mode: s.mode,
      intervalSec: Math.max(10, Math.min(Number(s.intervalSec) || 300, 86400)),
      retentionDays: Math.max(0, Math.min(Number(s.retentionDays) || 0, 3650)),
    };
    if (existing && existing.storage.mode !== "average" && s.mode === "average") out.aggregatedUntil = null;
  }
  return out;
}
