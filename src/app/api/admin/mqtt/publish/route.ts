import { admin, body, json, HttpError } from "@/lib/http";
import { publish } from "@/lib/mqtt-server";

export const POST = admin(async (req) => {
  const b = await body<{ topic?: string; payload?: unknown; retain?: boolean; qos?: 0 | 1 | 2 }>(req);
  const topic = (b.topic ?? "").trim();
  if (!topic || topic.includes("+") || topic.includes("#")) throw new HttpError(400, "Enter a full topic without wildcards");
  const payload = typeof b.payload === "string" ? b.payload : JSON.stringify(b.payload ?? {});
  try {
    await publish(topic, payload, { retain: b.retain, qos: b.qos });
  } catch (e) {
    throw new HttpError(503, (e as Error).message);
  }
  return json({ ok: true });
});
