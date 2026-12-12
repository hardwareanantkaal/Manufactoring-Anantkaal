import type { FieldDef, Stream } from "@/db/schema";
import { exampleValue } from "./fields";

function cppValue(f: FieldDef) {
  const v = exampleValue(f);
  if (f.type === "string") return `"${v}"`;
  if (f.type === "boolean") return "true";
  if (f.type === "object" || f.type === "array") return null;
  return String(v);
}

function docLines(fields: FieldDef[], deviceIdKey: string, includeDevice: boolean) {
  const lines: string[] = [];
  if (includeDevice && deviceIdKey) lines.push(`  doc["${deviceIdKey}"] = deviceId;`);
  for (const f of fields) {
    const v = cppValue(f);
    if (v === null) lines.push(`  doc["${f.key}"].to<${f.type === "object" ? "JsonObject" : "JsonArray"}>();`);
    else lines.push(`  doc["${f.key}"] = ${v};${f.unit ? ` // ${f.unit}` : ""}`);
  }
  return lines.join("\n");
}

export function esp32HttpCode(stream: Stream, projectSlug: string, apiBase: string) {
  const url = `${apiBase}/${projectSlug}/${stream.path}`;
  const tls = url.startsWith("https");
  return `// ESP32 → ${stream.name}
// Libraries: WiFi, HTTPClient (built in), ArduinoJson (v7)
#include <WiFi.h>
#include <HTTPClient.h>
${tls ? "#include <WiFiClientSecure.h>\n" : ""}#include <ArduinoJson.h>

const char* WIFI_SSID = "your-wifi";
const char* WIFI_PASS = "your-password";
const char* API_URL   = "${url}";
const char* API_KEY   = "${stream.requireKey ? "PASTE_PROJECT_API_KEY" : ""}";
String deviceId;

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  deviceId = WiFi.macAddress();
  deviceId.replace(":", "");
}

void sendData() {
  JsonDocument doc;
${docLines(stream.fields, stream.deviceIdKey, true)}
  String body;
  serializeJson(doc, body);

${tls ? "  WiFiClientSecure client;\n  client.setInsecure(); // or client.setCACert(rootCA) to check the certificate\n" : "  WiFiClient client;\n"}  HTTPClient http;
  http.begin(client, API_URL);
  http.addHeader("Content-Type", "application/json");
  if (strlen(API_KEY)) http.addHeader("x-api-key", API_KEY);
  int code = http.POST(body);
  Serial.printf("POST %d %s\\n", code, http.getString().c_str());
  http.end();
}

void loop() {
  sendData();
  delay(${Math.max(5, Math.min(stream.storage.intervalSec || 60, 300))} * 1000);
}
`;
}

export function esp32MqttCode(stream: Stream, host: string, port: number) {
  const topic = stream.topic.replace("{device}", "%s");
  const hasDevice = stream.topic.includes("{device}");
  return `// ESP32 → MQTT ${stream.name}
// Libraries: WiFi (built in), PubSubClient, ArduinoJson (v7)
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

const char* WIFI_SSID = "your-wifi";
const char* WIFI_PASS = "your-password";
const char* MQTT_HOST = "${host || "your-broker"}";
const int   MQTT_PORT = ${port};
const char* MQTT_USER = "";
const char* MQTT_PASS = "";

WiFiClient net;
PubSubClient mqtt(net);
String deviceId;
char topic[160];

void connectMqtt() {
  while (!mqtt.connected()) {
    if (mqtt.connect(deviceId.c_str(), MQTT_USER, MQTT_PASS)) break;
    delay(2000);
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) { delay(500); }
  deviceId = WiFi.macAddress();
  deviceId.replace(":", "");
  ${hasDevice ? `snprintf(topic, sizeof(topic), "${topic}", deviceId.c_str());` : `snprintf(topic, sizeof(topic), "%s", "${stream.topic}");`}
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(1024);
}

void loop() {
  connectMqtt();
  mqtt.loop();
  JsonDocument doc;
${docLines(stream.fields, stream.deviceIdKey, !hasDevice)}
  char payload[1024];
  size_t n = serializeJson(doc, payload);
  mqtt.publish(topic, payload, n);
  delay(${Math.max(5, Math.min(stream.storage.intervalSec || 60, 300))} * 1000);
}
`;
}

export function curlExample(stream: Stream, projectSlug: string, apiBase: string, body: unknown) {
  const url = `${apiBase}/${projectSlug}/${stream.path}`;
  const bs = "\\";
  const keyLine = stream.requireKey ? `\n  -H "x-api-key: PASTE_PROJECT_API_KEY" ${bs}` : "";
  return `curl -X POST "${url}" ${bs}
  -H "Content-Type: application/json" ${bs}${keyLine}
  -d '${JSON.stringify(body)}'

# Read history (newest first)
curl "${url}?device=device-001&limit=50"${stream.requireKey ? ` -H "x-api-key: PASTE_PROJECT_API_KEY"` : ""}

# Latest value of every device
curl "${url}/latest"${stream.requireKey ? ` -H "x-api-key: PASTE_PROJECT_API_KEY"` : ""}`;
}
