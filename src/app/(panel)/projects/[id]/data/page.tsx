"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, fmtTime } from "@/lib/client";
import type { HistoryRow, LatestRow, StreamRow } from "@/lib/types";
import { useProject } from "@/components/ProjectContext";
import { TimeChart } from "@/components/TimeChart";
import { Empty, Field, PageHeader } from "@/components/ui";

const RANGES = [
  { v: 60, l: "Last hour" }, { v: 360, l: "Last 6 hours" }, { v: 1440, l: "Last 24 hours" },
  { v: 10080, l: "Last 7 days" }, { v: 43200, l: "Last 30 days" }, { v: 0, l: "Custom" },
];

export default function DataPage() {
  const { project } = useProject();
  const [streams, setStreams] = useState<StreamRow[]>([]);
  const [sid, setSid] = useState("");
  const [devices, setDevices] = useState<string[]>([]);
  const [device, setDevice] = useState("");
  const [range, setRange] = useState(1440);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [picked, setSelected] = useState<string[] | null>(null);

  useEffect(() => {
    api<StreamRow[]>(`/api/admin/projects/${project.id}/streams`).then((s) => {
      setStreams(s);
      if (s[0]) setSid(s[0].id);
    });
  }, [project.id]);

  const stream = streams.find((s) => s.id === sid);
  const numeric = useMemo(() => stream?.fields.filter((f) => f.type === "number" || f.type === "integer").map((f) => f.key) ?? [], [stream]);
  const selected = picked ?? numeric.slice(0, 3);

  useEffect(() => {
    if (!sid) return;
    api<LatestRow[]>(`/api/admin/streams/${sid}/data?latest=1`).then((l) => setDevices(l.map((x) => x.deviceId)));
  }, [sid]);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams({ limit: "5000", order: "asc" });
    if (device) p.set("device", device);
    if (range) p.set("from", new Date(Date.now() - range * 60_000).toISOString());
    else {
      if (from) p.set("from", new Date(from).toISOString());
      if (to) p.set("to", new Date(to).toISOString());
    }
    return p.toString();
  }, [device, range, from, to]);

  useEffect(() => {
    if (!sid) return;
    api<HistoryRow[]>(`/api/admin/streams/${sid}/data?${buildQuery()}`).then(setRows);
  }, [sid, buildQuery]);

  if (!streams.length) return <Empty title="No data streams" text="Create an API endpoint or MQTT topic first." />;

  return (
    <>
      <PageHeader title="Data history" actions={<button className="btn-secondary" onClick={() => window.open(`/api/admin/streams/${sid}/data?${buildQuery()}&format=csv`)}>Download CSV</button>} />
      <div className="card mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Stream">
          <select className="input" value={sid} onChange={(e) => { setSid(e.target.value); setDevice(""); setSelected(null); }}>
            {streams.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.source})</option>)}
          </select>
        </Field>
        <Field label="Device">
          <select className="input" value={device} onChange={(e) => setDevice(e.target.value)}>
            <option value="">All devices</option>
            {devices.map((d) => <option key={d} value={d}>{d || "(no id)"}</option>)}
          </select>
        </Field>
        <Field label="Range">
          <select className="input" value={range} onChange={(e) => setRange(Number(e.target.value))}>
            {RANGES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
          </select>
        </Field>
        {range === 0 && (
          <>
            <Field label="From"><input className="input" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To"><input className="input" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          </>
        )}
      </div>
      {numeric.length > 0 && (
        <div className="card mb-5 p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {numeric.map((f) => (
              <label key={f} className="flex items-center gap-1.5 rounded-md bg-slate-50 px-2 py-1 text-xs">
                <input type="checkbox" checked={selected.includes(f)} onChange={(e) => setSelected(e.target.checked ? [...selected, f] : selected.filter((x) => x !== f))} /> {f}
              </label>
            ))}
          </div>
          <TimeChart rows={rows} fields={selected} height={320} />
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Time</th><th>Device</th><th>Samples</th>{stream?.fields.map((f) => <th key={f.key}>{f.key}{f.unit ? ` (${f.unit})` : ""}</th>)}</tr></thead>
          <tbody>
            {[...rows].reverse().slice(0, 500).map((r, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap text-xs text-slate-500">{fmtTime(r.ts)}</td>
                <td className="font-mono text-xs">{r.deviceId}</td>
                <td className="text-xs">{r.samples}</td>
                {stream?.fields.map((f) => <td key={f.key} className="font-mono text-xs">{typeof r.data[f.key] === "object" ? JSON.stringify(r.data[f.key]) : String(r.data[f.key] ?? "")}</td>)}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={10} className="py-6 text-center text-sm text-slate-400">No data in this range.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
