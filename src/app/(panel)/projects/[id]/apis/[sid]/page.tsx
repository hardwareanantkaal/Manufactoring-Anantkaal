"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, fmtTime, timeAgo } from "@/lib/client";
import type { HistoryRow, LatestRow, StreamRow } from "@/lib/types";
import { useProject } from "@/components/ProjectContext";
import { StreamEditor, STORAGE_TEXT } from "@/components/StreamEditor";
import { TimeChart } from "@/components/TimeChart";
import { Badge, CodeBlock, PageHeader } from "@/components/ui";

interface Detail {
  stream: StreamRow;
  example: Record<string, unknown>;
  code: { esp32: string; curl?: string };
  url: string | null;
  config: { apiBase: string; mqttHost: string; mqttPort: number; mqttEnabled: boolean };
}

export default function StreamPage() {
  const { project } = useProject();
  const { sid } = useParams<{ sid: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState<"docs" | "code" | "test" | "data">("docs");

  const load = useCallback(() => api<Detail>(`/api/admin/streams/${sid}`).then(setD), [sid]);
  useEffect(() => {
    load();
  }, [load]);

  if (!d) return <div className="text-sm text-slate-500">Loading…</div>;
  const s = d.stream;

  async function remove() {
    if (!confirm(`Delete "${s.name}" and all of its stored data?`)) return;
    await api(`/api/admin/streams/${s.id}`, { method: "DELETE" });
    window.location.href = `/projects/${project.id}/apis`;
  }

  return (
    <>
      <div className="mb-2 text-sm"><Link href={`/projects/${project.id}/apis`} className="text-brand-700 hover:underline">← APIs & MQTT</Link></div>
      <PageHeader
        title={s.name}
        sub={<span className="flex items-center gap-2"><Badge tone={s.source === "http" ? "blue" : "purple"}>{s.source.toUpperCase()}</Badge>{s.messageCount} messages · last {timeAgo(s.lastMessageAt)}</span>}
        actions={<><button className="btn-secondary" onClick={() => setEdit(true)}>Edit format</button><button className="btn-ghost text-red-600" onClick={remove}>Delete</button></>}
      />

      <div className="card mb-5 p-4">
        {s.source === "http" ? (
          <div className="font-mono text-sm"><Badge tone="green">POST</Badge> <Badge tone="slate">GET</Badge> <span className="ml-2 select-all">{d.url}</span></div>
        ) : (
          <div className="font-mono text-sm">
            Topic <span className="select-all font-semibold">{s.topic}</span>
            <span className="ml-3 font-sans text-xs text-slate-500">on {d.config.mqttHost || "your broker"}:{d.config.mqttPort}</span>
            {!d.config.mqttEnabled && <span className="ml-3 font-sans text-xs text-amber-700">MQTT_URL is not set on the server, so the worker is not listening yet.</span>}
          </div>
        )}
        <div className="mt-2 text-xs text-slate-500">{STORAGE_TEXT[s.storage.mode]}{["average", "sample"].includes(s.storage.mode) ? ` · interval ${s.storage.intervalSec}s` : ""}{s.storage.mode !== "latest" ? ` · keep ${s.storage.retentionDays || "∞"} days` : ""}</div>
      </div>

      <div className="mb-4 flex gap-1">
        {(["docs", "code", "test", "data"] as const).map((t) => (
          <button key={t} className={`btn-sm rounded-lg px-3 py-1.5 text-sm ${tab === t ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => setTab(t)}>
            {{ docs: "Format", code: "ESP32 code", test: "Test", data: "Received data" }[t]}
          </button>
        ))}
      </div>

      {tab === "docs" && <Docs d={d} />}
      {tab === "code" && (
        <div className="space-y-4">
          <CodeBlock code={d.code.esp32} lang="Arduino (ESP32)" />
          {d.code.curl && <CodeBlock code={d.code.curl} lang="curl" />}
        </div>
      )}
      {tab === "test" && <TestPanel d={d} onSent={load} />}
      {tab === "data" && <DataPanel stream={s} />}

      {edit && <StreamEditor projectId={project.id} projectSlug={project.slug} stream={s} source={s.source} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} />}
    </>
  );
}

function Docs({ d }: { d: Detail }) {
  const s = d.stream;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="card overflow-hidden">
        <table className="table">
          <thead><tr><th>Field</th><th>Type</th><th>Rules</th></tr></thead>
          <tbody>
            {s.deviceIdKey && (
              <tr><td className="font-mono text-xs">{s.deviceIdKey}</td><td className="text-xs">string</td><td className="text-xs text-slate-500">Device id{s.source === "mqtt" && s.topic.includes("{device}") ? " (taken from the topic)" : ", or send x-device-id header"}</td></tr>
            )}
            {s.fields.map((f) => (
              <tr key={f.key}>
                <td className="font-mono text-xs">{f.key}{f.required && <span className="text-red-500">*</span>}</td>
                <td className="text-xs">{f.type}{f.unit ? ` (${f.unit})` : ""}</td>
                <td className="text-xs text-slate-500">{[f.min !== undefined && `min ${f.min}`, f.max !== undefined && `max ${f.max}`, f.description].filter(Boolean).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">{s.strict ? "Unknown keys are rejected." : "Extra keys are accepted and stored."}</div>
      </div>
      <div className="space-y-3">
        <CodeBlock code={JSON.stringify(d.example, null, 2)} lang="Example message" />
        {s.source === "http" && (
          <div className="card p-4 text-sm text-slate-600">
            <p><b>Send:</b> <code>POST</code> the JSON (or an array of up to 500 objects).{s.requireKey && <> Add the header <code>x-api-key</code> with a key from Settings & keys.</>}</p>
            {s.allowRead && <p className="mt-2"><b>Read:</b> <code>GET</code> the same URL with <code>?device=&amp;from=&amp;to=&amp;limit=</code>, or <code>/latest</code> for the newest value of each device.</p>}
            <p className="mt-2"><b>Replies:</b> 200 ok, 401 wrong key, 404 unknown endpoint, 422 JSON does not match the format.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function TestPanel({ d, onSent }: { d: Detail; onSent: () => void }) {
  const [payload, setPayload] = useState(JSON.stringify(d.example, null, 2));
  const [device, setDevice] = useState("");
  const [res, setRes] = useState<string>("");
  async function send() {
    try {
      const r = await api(`/api/admin/streams/${d.stream.id}/test`, { method: "POST", json: { payload: JSON.parse(payload), deviceId: device || undefined } });
      setRes(JSON.stringify(r, null, 2));
      onSent();
    } catch (e) {
      const err = e as Error & { details?: unknown };
      setRes(`${err.message}\n${err.details ? JSON.stringify(err.details, null, 2) : ""}`);
    }
  }
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="card space-y-3 p-4">
        <div className="text-sm text-slate-600">Send a message as if a device sent it. It is checked and stored like real data.</div>
        <input className="input" placeholder="Device id (optional)" value={device} onChange={(e) => setDevice(e.target.value)} />
        <textarea className="input font-mono text-xs" rows={12} value={payload} onChange={(e) => setPayload(e.target.value)} />
        <button className="btn-primary" onClick={send}>Send test message</button>
      </div>
      <CodeBlock code={res || "Response appears here"} lang="Response" />
    </div>
  );
}

function DataPanel({ stream }: { stream: StreamRow }) {
  const [latest, setLatest] = useState<LatestRow[]>([]);
  const [hist, setHist] = useState<HistoryRow[]>([]);
  const numeric = stream.fields.filter((f) => f.type === "number" || f.type === "integer").map((f) => f.key);

  useEffect(() => {
    const load = () => {
      api<LatestRow[]>(`/api/admin/streams/${stream.id}/data?latest=1`).then(setLatest);
      api<HistoryRow[]>(`/api/admin/streams/${stream.id}/data?limit=200`).then(setHist);
    };
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [stream.id]);

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="mb-2 text-sm font-semibold">Latest value per device <span className="font-normal text-slate-400">(updates every 3 s)</span></div>
        <table className="table">
          <thead><tr><th>Device</th><th>Time</th><th>Data</th></tr></thead>
          <tbody>
            {latest.map((r) => (
              <tr key={r.deviceId}><td className="font-mono text-xs">{r.deviceId || "–"}</td><td className="text-xs text-slate-500">{timeAgo(r.ts)}</td><td className="font-mono text-xs">{JSON.stringify(r.data)}</td></tr>
            ))}
            {!latest.length && <tr><td colSpan={3} className="text-sm text-slate-400">No data received yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {numeric.length > 0 && stream.storage.mode !== "latest" && (
        <div className="card p-4"><TimeChart rows={hist} fields={numeric} /></div>
      )}
      <div className="card overflow-x-auto p-4">
        <div className="mb-2 flex items-center text-sm font-semibold">
          Stored history (newest 200)
          <button className="btn-ghost btn-sm ml-auto text-red-600" onClick={async () => { if (confirm("Delete all stored data of this stream?")) { await api(`/api/admin/streams/${stream.id}/data`, { method: "DELETE" }); setHist([]); setLatest([]); } }}>Clear data</button>
        </div>
        {stream.storage.mode === "average" && <div className="mb-2 text-xs text-slate-500">Averages are written when each interval ends, so new rows appear every {Math.round(stream.storage.intervalSec / 60)} min.</div>}
        <table className="table">
          <thead><tr><th>Time</th><th>Device</th><th>Samples</th><th>Data</th></tr></thead>
          <tbody>
            {hist.map((r, i) => (
              <tr key={i}><td className="whitespace-nowrap text-xs text-slate-500">{fmtTime(r.ts)}</td><td className="font-mono text-xs">{r.deviceId}</td><td className="text-xs">{r.samples}</td><td className="font-mono text-xs">{JSON.stringify(r.data)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
