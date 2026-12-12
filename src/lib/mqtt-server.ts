import mqtt, { type MqttClient } from "mqtt";

const g = globalThis as unknown as { akMqtt?: MqttClient };

/** A lazily created MQTT connection used by the panel to publish commands. */
export function getPublisher(): MqttClient | null {
  if (!process.env.MQTT_URL) return null;
  if (!g.akMqtt) {
    g.akMqtt = mqtt.connect(process.env.MQTT_URL, {
      username: process.env.MQTT_USERNAME || undefined,
      password: process.env.MQTT_PASSWORD || undefined,
      clientId: `ak-panel-${Math.random().toString(16).slice(2, 10)}`,
      reconnectPeriod: 5000,
    });
    g.akMqtt.on("error", (e) => console.error("[mqtt panel]", e.message));
  }
  return g.akMqtt;
}

export async function publish(topic: string, payload: string, opts: { qos?: 0 | 1 | 2; retain?: boolean } = {}) {
  const c = getPublisher();
  if (!c) throw new Error("MQTT is not configured (MQTT_URL is empty)");
  if (!c.connected) {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Could not connect to the MQTT broker")), 5000);
      c.once("connect", () => { clearTimeout(t); resolve(); });
    });
  }
  await c.publishAsync(topic, payload, { qos: opts.qos ?? 0, retain: opts.retain ?? false });
}
