import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { checkKey } from "./apikeys";
import { HttpError } from "./http";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-api-key, x-device-id, authorization",
};

/** Find the endpoint and check the device's API key. */
export async function resolveEndpoint(req: Request, projectSlug: string, path: string) {
  const [row] = await db
    .select({ stream: schema.streams, project: schema.projects })
    .from(schema.streams)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.streams.projectId))
    .where(and(eq(schema.projects.slug, projectSlug), eq(schema.streams.source, "http"), eq(schema.streams.path, path)))
    .limit(1);
  if (!row) throw new HttpError(404, "Endpoint not found");
  if (!row.stream.enabled) throw new HttpError(403, "Endpoint is disabled");
  if (row.stream.requireKey) {
    const url = new URL(req.url);
    const auth = req.headers.get("authorization");
    const key = req.headers.get("x-api-key") ?? (auth?.startsWith("Bearer ") ? auth.slice(7) : null) ?? url.searchParams.get("key");
    const projectId = await checkKey(key);
    if (!projectId || projectId !== row.project.id) throw new HttpError(401, "Missing or wrong API key");
  }
  return row;
}
