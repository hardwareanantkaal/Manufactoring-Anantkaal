import {
  pgTable, uuid, text, timestamp, integer, jsonb, boolean, bigserial, index,
  uniqueIndex, customType, primaryKey,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/* ---------- Shared JSON shapes ---------- */

export type FieldType = "number" | "integer" | "string" | "boolean" | "object" | "array";

export interface FieldDef {
  key: string;
  type: FieldType;
  required?: boolean;
  unit?: string;
  description?: string;
  min?: number;
  max?: number;
}

/** How incoming data is kept in the database. */
export interface StoragePolicy {
  /**
   * all     = store every message
   * average = store the average of numeric fields per device for every interval
   * sample  = store at most one message per device per interval (the first one)
   * latest  = keep only the latest value per device, no history
   */
  mode: "all" | "average" | "sample" | "latest";
  intervalSec: number;
  /** Delete history older than this many days. 0 = keep forever. */
  retentionDays: number;
}

export interface TestStep {
  id: string;
  /** send: write text. expect: wait for a line matching a regex. delay: wait. */
  type: "send" | "expect" | "delay";
  label?: string;
  text?: string;
  /** Regex for "expect" steps. Named groups are saved in the result. */
  pattern?: string;
  timeoutMs?: number;
  /** Fail the whole test if this step fails (default true). */
  critical?: boolean;
}

export interface Widget {
  i: string;
  type: "value" | "line" | "table" | "gauge" | "status" | "text";
  title: string;
  streamId?: string;
  field?: string;
  fields?: string[];
  deviceId?: string;
  /** For line charts: time range in minutes. */
  rangeMin?: number;
  min?: number;
  max?: number;
  unit?: string;
  text?: string;
}

export interface WidgetLayout {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Dashboard {
  widgets: Widget[];
  layout: WidgetLayout[];
}

/* ---------- Tables ---------- */

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull().default(""),
  color: text("color").notNull().default("#2563eb"),
  dashboard: jsonb("dashboard").$type<Dashboard>().notNull().default({ widgets: [], layout: [] }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("projects_slug_idx").on(t.slug)]);

export const firmwares = pgTable("firmwares", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  version: text("version").notNull(),
  chip: text("chip").notNull(), // esp32 | esp32s2 | esp32s3 | esp32c3 | esp32c6 | esp8266 | stm32
  notes: text("notes").notNull().default(""),
  flashBaud: integer("flash_baud").notNull().default(921600),
  monitorBaud: integer("monitor_baud").notNull().default(115200),
  eraseAll: boolean("erase_all").notNull().default(false),
  isDefault: boolean("is_default").notNull().default(false),
  testSteps: jsonb("test_steps").$type<TestStep[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("firmwares_project_idx").on(t.projectId)]);

export const firmwareFiles = pgTable("firmware_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  firmwareId: uuid("firmware_id").notNull().references(() => firmwares.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  offset: integer("offset").notNull().default(0),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  data: bytea("data").notNull(),
}, (t) => [index("firmware_files_fw_idx").on(t.firmwareId)]);

export const flashLogs = pgTable("flash_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  firmwareId: uuid("firmware_id").references(() => firmwares.id, { onDelete: "set null" }),
  firmwareLabel: text("firmware_label").notNull().default(""),
  mac: text("mac").notNull().default(""),
  chip: text("chip").notNull().default(""),
  status: text("status").notNull(), // success | failed | test_failed
  durationMs: integer("duration_ms").notNull().default(0),
  testResults: jsonb("test_results").$type<Record<string, unknown>[]>().notNull().default([]),
  captured: jsonb("captured").$type<Record<string, string>>().notNull().default({}),
  log: text("log").notNull().default(""),
  operator: text("operator").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("flash_logs_project_idx").on(t.projectId, t.createdAt), index("flash_logs_mac_idx").on(t.mac)]);

/** A data stream is a custom HTTP API endpoint or an MQTT topic with its JSON format. */
export const streams = pgTable("streams", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  source: text("source").notNull(), // http | mqtt
  /** http: path segment, e.g. "telemetry" -> /api/v1/<project>/telemetry */
  path: text("path").notNull().default(""),
  /** mqtt: topic pattern, e.g. "anantkaal/smart-lock/{device}/telemetry" */
  topic: text("topic").notNull().default(""),
  description: text("description").notNull().default(""),
  fields: jsonb("fields").$type<FieldDef[]>().notNull().default([]),
  /** Reject keys that are not in the field list. */
  strict: boolean("strict").notNull().default(false),
  /** JSON key that holds the device id (http). For mqtt, {device} in the topic wins. */
  deviceIdKey: text("device_id_key").notNull().default("deviceId"),
  requireKey: boolean("require_key").notNull().default(true),
  allowRead: boolean("allow_read").notNull().default(true),
  storage: jsonb("storage").$type<StoragePolicy>().notNull().default({ mode: "all", intervalSec: 300, retentionDays: 90 }),
  enabled: boolean("enabled").notNull().default(true),
  /** Average mode: raw points up to this time have been aggregated. */
  aggregatedUntil: timestamp("aggregated_until", { withTimezone: true }),
  messageCount: integer("message_count").notNull().default(0),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("streams_project_idx").on(t.projectId)]);

/** Stored history. */
export const datapoints = pgTable("datapoints", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  streamId: uuid("stream_id").notNull().references(() => streams.id, { onDelete: "cascade" }),
  deviceId: text("device_id").notNull().default(""),
  ts: timestamp("ts", { withTimezone: true }).notNull().defaultNow(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  /** Number of raw messages behind an averaged row. */
  samples: integer("samples").notNull().default(1),
}, (t) => [index("datapoints_stream_ts_idx").on(t.streamId, t.ts), index("datapoints_stream_dev_ts_idx").on(t.streamId, t.deviceId, t.ts)]);

/** Raw messages waiting to be averaged (average mode only). */
export const rawPoints = pgTable("raw_points", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  streamId: uuid("stream_id").notNull().references(() => streams.id, { onDelete: "cascade" }),
  deviceId: text("device_id").notNull().default(""),
  ts: timestamp("ts", { withTimezone: true }).notNull().defaultNow(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
}, (t) => [index("raw_points_stream_ts_idx").on(t.streamId, t.ts)]);

/** Latest message per device per stream, for live views. */
export const latestValues = pgTable("latest_values", {
  streamId: uuid("stream_id").notNull().references(() => streams.id, { onDelete: "cascade" }),
  deviceId: text("device_id").notNull().default(""),
  ts: timestamp("ts", { withTimezone: true }).notNull().defaultNow(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
}, (t) => [primaryKey({ columns: [t.streamId, t.deviceId] })]);

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  keyHash: text("key_hash").notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("api_keys_hash_idx").on(t.keyHash)]);

export type Project = typeof projects.$inferSelect;
export type Firmware = typeof firmwares.$inferSelect;
export type FirmwareFile = typeof firmwareFiles.$inferSelect;
export type FlashLog = typeof flashLogs.$inferSelect;
export type Stream = typeof streams.$inferSelect;
export type ApiKey = typeof apiKeys.$inferSelect;
