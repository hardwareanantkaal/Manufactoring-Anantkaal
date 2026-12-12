import type { TestStep, FieldDef, StoragePolicy } from "@/db/schema";

export interface FirmwareFileMeta { id: string; firmwareId: string; filename: string; offset: number; size: number; sha256: string }
export interface FirmwareRow {
  id: string; projectId: string; name: string; version: string; chip: string; notes: string;
  flashBaud: number; monitorBaud: number; eraseAll: boolean; isDefault: boolean; testSteps: TestStep[];
  createdAt: string; files: FirmwareFileMeta[];
}
export interface StreamRow {
  id: string; projectId: string; name: string; source: "http" | "mqtt"; path: string; topic: string; description: string;
  fields: FieldDef[]; strict: boolean; deviceIdKey: string; requireKey: boolean; allowRead: boolean; storage: StoragePolicy;
  enabled: boolean; messageCount: number; lastMessageAt: string | null; createdAt: string;
}
export interface FlashLogRow {
  id: string; firmwareId: string | null; firmwareLabel: string; mac: string; chip: string; status: string; durationMs: number;
  testResults: { label: string; ok: boolean; detail?: string }[]; captured: Record<string, string>; log: string; operator: string; createdAt: string;
}
export interface LatestRow { streamId: string; deviceId: string; ts: string; data: Record<string, unknown> }
export interface HistoryRow { ts: string; deviceId: string; data: Record<string, unknown>; samples: number }
