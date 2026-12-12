import { admin, body, json } from "@/lib/http";
import { getStream, type Ctx } from "@/lib/repo";
import { ingest } from "@/lib/ingest";

/** Send a test message from the panel, as if a device sent it. */
export const POST = admin(async (req, { params }: Ctx<{ sid: string }>) => {
  const { sid } = await params;
  const stream = await getStream(sid);
  const b = await body<{ payload: unknown; deviceId?: string }>(req);
  const r = await ingest(stream, b.payload, b.deviceId || undefined);
  return json(r, r.ok ? 200 : 422);
});
