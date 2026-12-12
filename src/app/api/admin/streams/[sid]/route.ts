import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, body, json } from "@/lib/http";
import { getProject, getStream, type Ctx } from "@/lib/repo";
import { normalizeStreamInput } from "@/lib/streams";
import { publicConfig } from "@/lib/config";
import { curlExample, esp32HttpCode, esp32MqttCode } from "@/lib/codegen";
import { exampleMessage } from "@/lib/fields";

type P = Ctx<{ sid: string }>;

export const GET = admin(async (_req, { params }: P) => {
  const { sid } = await params;
  const stream = await getStream(sid);
  const project = await getProject(stream.projectId);
  const cfg = publicConfig();
  const example = exampleMessage(stream.fields, stream.source === "http" || !stream.topic.includes("{device}") ? stream.deviceIdKey : undefined);
  const code =
    stream.source === "http"
      ? { esp32: esp32HttpCode(stream, project.slug, cfg.apiBase), curl: curlExample(stream, project.slug, cfg.apiBase, example) }
      : { esp32: esp32MqttCode(stream, cfg.mqttHost, cfg.mqttPort) };
  const url = stream.source === "http" ? `${cfg.apiBase}/${project.slug}/${stream.path}` : null;
  return json({ stream, project, example, code, url, config: cfg });
});

export const PATCH = admin(async (req, { params }: P) => {
  const { sid } = await params;
  const stream = await getStream(sid);
  const project = await getProject(stream.projectId);
  const input = await normalizeStreamInput(await body(req), project, stream);
  const [row] = await db.update(schema.streams).set(input).where(eq(schema.streams.id, sid)).returning();
  return json(row);
});

export const DELETE = admin(async (_req, { params }: P) => {
  const { sid } = await params;
  await db.delete(schema.streams).where(eq(schema.streams.id, sid));
  return json({ ok: true });
});
