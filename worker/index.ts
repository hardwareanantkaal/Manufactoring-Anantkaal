/**
 * Background worker:
 *  - subscribes to every enabled MQTT stream's topic on the existing broker and saves messages
 *  - builds the 5-minute (or any interval) averages
 *  - deletes old history according to each stream's retention
 * Run with:  npm run worker
 */
import "./env";

import mqtt, { type MqttClient } from "mqtt";
import { eq, and } from "drizzle-orm";
import { db, schema } from "../src/db";
import type { Stream } from "../src/db/schema";
import { ingest } from "../src/lib/ingest";
import { runAggregation, runRetention } from "../src/lib/jobs";
import { topicMatcher, topicToSubscription } from "../src/lib/topics";

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

let client: MqttClient | null = null;
let routes: { stream: Stream; match: ReturnType<typeof topicMatcher> }[] = [];
let subscribed = new Set<string>();

async function loadStreams() {
  const list = await db
    .select()
    .from(schema.streams)
    .where(and(eq(schema.streams.source, "mqtt"), eq(schema.streams.enabled, true)));
  routes = list.map((s) => ({ stream: s, match: topicMatcher(s.topic) }));
  if (!client || !client.connected) return;

  const wanted = new Set(list.map((s) => topicToSubscription(s.topic)));
  const toAdd = [...wanted].filter((t) => !subscribed.has(t));
  const toRemove = [...subscribed].filter((t) => !wanted.has(t));
  if (toAdd.length) {
    await client.subscribeAsync(toAdd, { qos: 0 });
    log("subscribed", toAdd);
  }
  if (toRemove.length) {
    await client.unsubscribeAsync(toRemove);
    log("unsubscribed", toRemove);
  }
  subscribed = wanted;
}

function startMqtt() {
  const url = process.env.MQTT_URL;
  if (!url) {
    log("MQTT_URL is empty: MQTT ingest is off, jobs still run");
    return;
  }
  client = mqtt.connect(url, {
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined,
    clientId: `ak-worker-${Math.random().toString(16).slice(2, 10)}`,
    reconnectPeriod: 5000,
  });
  client.on("connect", () => {
    log("connected to MQTT broker");
    subscribed = new Set();
    loadStreams().catch((e) => log("load error", e));
  });
  client.on("error", (e) => log("mqtt error:", e.message));
  client.on("message", async (topic, buf) => {
    let payload: unknown;
    try {
      payload = JSON.parse(buf.toString("utf8"));
    } catch {
      return; // not JSON, ignore
    }
    for (const r of routes) {
      const m = r.match(topic);
      if (!m.match) continue;
      try {
        const res = await ingest(r.stream, payload, m.deviceId);
        if (!res.ok) log(`rejected on ${topic}:`, res.errors?.join("; "));
      } catch (e) {
        log("ingest error", e);
      }
    }
  });
}

async function jobs() {
  try {
    await runAggregation();
  } catch (e) {
    log("aggregation error", e);
  }
}

async function main() {
  startMqtt();
  await loadStreams();
  setInterval(() => loadStreams().catch((e) => log("load error", e)), 15_000); // pick up new topics
  setInterval(jobs, 30_000);
  setInterval(() => runRetention().catch((e) => log("retention error", e)), 60 * 60_000);
  await jobs();
  await runRetention().catch(() => {});
  log("worker running");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
