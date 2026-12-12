"use client";

import { useState } from "react";
import type { FieldDef, FieldType, StoragePolicy } from "@/db/schema";
import { api } from "@/lib/client";
import type { StreamRow } from "@/lib/types";
import { ErrorText, Field, Modal } from "./ui";

const TYPES: FieldType[] = ["number", "integer", "string", "boolean", "object", "array"];

export const STORAGE_TEXT: Record<StoragePolicy["mode"], string> = {
  all: "Save every message",
  average: "Save the average of each interval (e.g. every 5 minutes)",
  sample: "Save at most one message per interval",
  latest: "Keep only the latest value (no history)",
};

function inferFields(sample: string, deviceIdKey: string): FieldDef[] {
  const o = JSON.parse(sample);
  if (typeof o !== "object" || o === null || Array.isArray(o)) throw new Error("Paste a JSON object");
  return Object.entries(o)
    .filter(([k]) => k !== deviceIdKey)
    .map(([key, v]) => ({
      key,
      type: (typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v === "boolean" ? "boolean" : typeof v === "string" ? "string" : Array.isArray(v) ? "array" : "object") as FieldType,
      required: false,
    }));
}

export function StreamEditor({ projectId, projectSlug, stream, source, onClose, onSaved }: {
  projectId: string; projectSlug: string; stream?: StreamRow; source: "http" | "mqtt"; onClose: () => void; onSaved: (s: StreamRow) => void;
}) {
  const [f, setF] = useState({
    name: stream?.name ?? "",
    path: stream?.path ?? "",
    topic: stream?.topic ?? `anantkaal/${projectSlug}/{device}/data`,
    description: stream?.description ?? "",
    fields: stream?.fields ?? ([{ key: "temperature", type: "number", unit: "°C", required: false }] as FieldDef[]),
    strict: stream?.strict ?? false,
    deviceIdKey: stream?.deviceIdKey ?? "deviceId",
    requireKey: stream?.requireKey ?? true,
    allowRead: stream?.allowRead ?? true,
    enabled: stream?.enabled ?? true,
    storage: stream?.storage ?? ({ mode: "all", intervalSec: 300, retentionDays: 90 } as StoragePolicy),
  });
  const [sample, setSample] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const setField = (i: number, p: Partial<FieldDef>) => setF({ ...f, fields: f.fields.map((x, j) => (j === i ? { ...x, ...p } : x)) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body = { ...f, source };
      const s = stream
        ? await api<StreamRow>(`/api/admin/streams/${stream.id}`, { method: "PATCH", json: body })
        : await api<StreamRow>(`/api/admin/projects/${projectId}/streams`, { method: "POST", json: body });
      onSaved(s);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`${stream ? "Edit" : "New"} ${source === "http" ? "API endpoint" : "MQTT topic"}`} wide>
      <form onSubmit={save} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Telemetry" required /></Field>
          {source === "http" ? (
            <Field label="Endpoint path" hint={`URL: /api/v1/${projectSlug}/${f.path || "<path>"}`}>
              <input className="input font-mono" value={f.path} onChange={(e) => setF({ ...f, path: e.target.value })} placeholder="telemetry" />
            </Field>
          ) : (
            <Field label="MQTT topic" hint="{device} is replaced by the device id. + and # wildcards also work.">
              <input className="input font-mono" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} required />
            </Field>
          )}
        </div>
        <Field label="Description"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">JSON fields</span>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setF({ ...f, fields: [...f.fields, { key: "", type: "number", required: false }] })}>+ Add field</button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="table">
              <thead><tr><th>Key</th><th>Type</th><th>Unit</th><th>Min</th><th>Max</th><th>Required</th><th /></tr></thead>
              <tbody>
                {f.fields.map((x, i) => (
                  <tr key={i}>
                    <td><input className="input font-mono text-xs" value={x.key} onChange={(e) => setField(i, { key: e.target.value })} placeholder="humidity" /></td>
                    <td>
                      <select className="input text-xs" value={x.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })}>
                        {TYPES.map((t) => <option key={t}>{t}</option>)}
                      </select>
                    </td>
                    <td><input className="input w-20 text-xs" value={x.unit ?? ""} onChange={(e) => setField(i, { unit: e.target.value })} /></td>
                    <td><input className="input w-20 text-xs" type="number" value={x.min ?? ""} onChange={(e) => setField(i, { min: e.target.value === "" ? undefined : Number(e.target.value) })} disabled={!["number", "integer"].includes(x.type)} /></td>
                    <td><input className="input w-20 text-xs" type="number" value={x.max ?? ""} onChange={(e) => setField(i, { max: e.target.value === "" ? undefined : Number(e.target.value) })} disabled={!["number", "integer"].includes(x.type)} /></td>
                    <td className="text-center"><input type="checkbox" checked={!!x.required} onChange={(e) => setField(i, { required: e.target.checked })} /></td>
                    <td><button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setF({ ...f, fields: f.fields.filter((_, j) => j !== i) })}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs text-brand-700">Create fields from a sample JSON message</summary>
            <div className="mt-2 flex gap-2">
              <textarea className="input font-mono text-xs" rows={3} placeholder='{"temperature": 24.5, "humidity": 60, "relay": true}' value={sample} onChange={(e) => setSample(e.target.value)} />
              <button type="button" className="btn-secondary btn-sm self-start" onClick={() => { try { setF({ ...f, fields: inferFields(sample, f.deviceIdKey) }); setError(""); } catch (e) { setError((e as Error).message); } }}>Use</button>
            </div>
          </details>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Device id key in JSON" hint={source === "mqtt" ? "Used when the topic has no {device}." : "Devices can also send the x-device-id header."}>
            <input className="input font-mono" value={f.deviceIdKey} onChange={(e) => setF({ ...f, deviceIdKey: e.target.value })} />
          </Field>
          <div className="space-y-2 pt-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.strict} onChange={(e) => setF({ ...f, strict: e.target.checked })} /> Reject keys that are not in the list</label>
            {source === "http" && <label className="flex items-center gap-2"><input type="checkbox" checked={f.requireKey} onChange={(e) => setF({ ...f, requireKey: e.target.checked })} /> Require an API key</label>}
            {source === "http" && <label className="flex items-center gap-2"><input type="checkbox" checked={f.allowRead} onChange={(e) => setF({ ...f, allowRead: e.target.checked })} /> Allow reading data back with GET</label>}
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Enabled</label>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="mb-3 text-sm font-semibold">How to store the data</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(STORAGE_TEXT) as StoragePolicy["mode"][]).map((m) => (
              <label key={m} className={`flex cursor-pointer items-start gap-2 rounded-lg border bg-white p-3 text-sm ${f.storage.mode === m ? "border-brand-500 ring-2 ring-brand-100" : "border-slate-200"}`}>
                <input type="radio" className="mt-0.5" checked={f.storage.mode === m} onChange={() => setF({ ...f, storage: { ...f.storage, mode: m } })} />
                <span><b className="capitalize">{m}</b><br /><span className="text-xs text-slate-500">{STORAGE_TEXT[m]}</span></span>
              </label>
            ))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(f.storage.mode === "average" || f.storage.mode === "sample") && (
              <Field label="Interval">
                <select className="input" value={f.storage.intervalSec} onChange={(e) => setF({ ...f, storage: { ...f.storage, intervalSec: Number(e.target.value) } })}>
                  {[[30, "30 seconds"], [60, "1 minute"], [300, "5 minutes"], [600, "10 minutes"], [900, "15 minutes"], [1800, "30 minutes"], [3600, "1 hour"], [86400, "1 day"]].map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>
            )}
            {f.storage.mode !== "latest" && (
              <Field label="Keep history for (days)" hint="0 = keep forever">
                <input className="input" type="number" min={0} value={f.storage.retentionDays} onChange={(e) => setF({ ...f, storage: { ...f.storage, retentionDays: Number(e.target.value) } })} />
              </Field>
            )}
          </div>
        </div>

        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
