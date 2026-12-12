export function publicConfig() {
  return {
    apiBase: (process.env.PUBLIC_API_BASE ?? "http://localhost:3000/api/v1").replace(/\/$/, ""),
    mqttHost: process.env.MQTT_PUBLIC_HOST ?? "",
    mqttPort: Number(process.env.MQTT_PUBLIC_PORT ?? 1883),
    mqttEnabled: Boolean(process.env.MQTT_URL),
  };
}
export type PublicConfig = ReturnType<typeof publicConfig>;
