"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { GridLayout, useContainerWidth, type Layout } from "react-grid-layout";
import type { Dashboard as DashboardData, Widget, WidgetLayout } from "@/db/schema";
import { api, timeAgo } from "@/lib/client";
import type { HistoryRow, LatestRow, StreamRow } from "@/lib/types";
import { useProject } from "./ProjectContext";
import { TimeChart } from "./TimeChart";
import { Empty, Field, Modal, PageHeader } from "./ui";

interface Live { now: string; streams: { id: string; name: string; lastMessageAt: string | null; messageCount: number }[]; latest: LatestRow[] }

const TYPES: { id: Widget["type"]; label: string; size: [number, number] }[] = [
  { id: "value", label: "Live value", size: [3, 3] },
  { id: "gauge", label: "Gauge", size: [3, 4] },
  { id: "line", label: "History chart", size: [6, 6] },
  { id: "table", label: "Devices table (live)", size: [6, 5] },
  { id: "status", label: "Online / offline", size: [3, 3] },
  { id: "text", label: "Note", size: [3, 3] },
];

const uid = () => Math.random().toString(36).slice(2, 10);

export default function Dashboard() {
  const { project, reload } = useProject();
  const [dash, setDash] = useState<DashboardData>(project.dashboard ?? { widgets: [], layout: [] });
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [streams, setStreams] = useState<StreamRow[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [form, setForm] = useState<Widget | null>(null);
  const { width, containerRef, mounted } = useContainerWidth();

  useEffect(() => {
    api<StreamRow[]>(`/api/admin/projects/${project.id}/streams`).then(setStreams);
  }, [project.id]);

  useEffect(() => {
    const load = () => api<Live>(`/api/admin/projects/${project.id}/live`).then(setLive).catch(() => {});
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [project.id]);

  async function save() {
    await api(`/api/admin/projects/${project.id}`, { method: "PATCH", json: { dashboard: dash } });
    setDirty(false);
    setEditing(false);
    reload();
  }

  function upsertWidget(w: Widget) {
    const exists = dash.widgets.some((x) => x.i === w.i);
    const size = TYPES.find((t) => t.id === w.type)!.size;
    const maxY = dash.layout.reduce((a, l) => Math.max(a, l.y + l.h), 0);
    setDash({
      widgets: exists ? dash.widgets.map((x) => (x.i === w.i ? w : x)) : [...dash.widgets, w],
      layout: exists ? dash.layout : [...dash.layout, { i: w.i, x: 0, y: maxY, w: size[0], h: size[1] }],
    });
    setDirty(true);
    setForm(null);
  }

  function removeWidget(i: string) {
    setDash({ widgets: dash.widgets.filter((w) => w.i !== i), layout: dash.layout.filter((l) => l.i !== i) });
    setDirty(true);
  }

  const onLayout = useCallback((l: Layout) => {
    if (!editing) return;
    setDash((d) => ({ ...d, layout: l.map(({ i, x, y, w, h }) => ({ i, x, y, w, h })) as WidgetLayout[] }));
    setDirty(true);
  }, [editing]);

  return (
    <>
      <PageHeader
        title="Dashboard"
        sub={live ? `${live.streams.length} data streams · ${new Set(live.latest.map((l) => l.deviceId)).size} devices seen` : undefined}
        actions={
          editing ? (
            <>
              <button className="btn-secondary" onClick={() => setForm({ i: uid(), type: "value", title: "", streamId: streams[0]?.id, rangeMin: 60 })}>+ Add widget</button>
              <button className="btn-ghost" onClick={() => { setDash(project.dashboard); setEditing(false); setDirty(false); }}>Cancel</button>
              <button className="btn-primary" onClick={save} disabled={!dirty}>Save layout</button>
            </>
          ) : (
            <button className="btn-secondary" onClick={() => setEditing(true)}>Customize</button>
          )
        }
      />
      {editing && <div className="mb-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">Drag widgets by their title, resize from the bottom-right corner, then press Save layout.</div>}
      {dash.widgets.length === 0 ? (
        <Empty
          title="Your dashboard is empty"
          text={streams.length ? "Add live values, gauges and history charts from your APIs and MQTT topics." : "Create an API endpoint or MQTT topic first, then add widgets here."}
          action={streams.length ? <button className="btn-primary" onClick={() => { setEditing(true); setForm({ i: uid(), type: "value", title: "", streamId: streams[0]?.id, rangeMin: 60 }); }}>Add a widget</button> : undefined}
        />
      ) : (
        <div ref={containerRef}>
          {mounted && (
            <GridLayout
              width={width}
              layout={dash.layout}
              gridConfig={{ cols: 12, rowHeight: 40, margin: [14, 14], containerPadding: [0, 0] }}
              dragConfig={{ enabled: editing, handle: ".widget-drag" }}
              resizeConfig={{ enabled: editing }}
              onLayoutChange={onLayout}
            >
              {dash.widgets.map((w) => (
                <div key={w.i} className="card flex flex-col overflow-hidden">
                  <div className={`flex items-center gap-2 border-b border-slate-100 px-3 py-1.5 ${editing ? "widget-drag bg-slate-50" : ""}`}>
                    <span className="truncate text-xs font-semibold text-slate-600">{w.title || streams.find((s) => s.id === w.streamId)?.name}</span>
                    {editing && (
                      <span className="ml-auto flex gap-1">
                        <button className="text-xs text-brand-700" onMouseDown={(e) => e.stopPropagation()} onClick={() => setForm(w)}>Edit</button>
                        <button className="text-xs text-red-600" onMouseDown={(e) => e.stopPropagation()} onClick={() => removeWidget(w.i)}>Remove</button>
                      </span>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 p-3">
                    <WidgetBody w={w} live={live} stream={streams.find((s) => s.id === w.streamId)} />
                  </div>
                </div>
              ))}
            </GridLayout>
          )}
        </div>
      )}
      {form && <WidgetForm w={form} streams={streams} live={live} onClose={() => setForm(null)} onSave={upsertWidget} />}
    </>
  );
}

function pickLatest(live: Live | null, w: Widget) {
  if (!live || !w.streamId) return null;
  const rows = live.latest.filter((l) => l.streamId === w.streamId && (!w.deviceId || l.deviceId === w.deviceId) && (!w.field || l.data[w.field] !== undefined));
  return rows.sort((a, b) => +new Date(b.ts) - +new Date(a.ts))[0] ?? null;
}

function WidgetBody({ w, live, stream }: { w: Widget; live: Live | null; stream?: StreamRow }) {
  if (w.type === "text") return <div className="whitespace-pre-wrap text-sm text-slate-600">{w.text}</div>;
  if (!stream) return <div className="text-xs text-slate-400">Stream was deleted</div>;
  const unit = w.unit ?? stream.fields.find((f) => f.key === w.field)?.unit ?? "";

  if (w.type === "value") {
    const row = pickLatest(live, w);
    const v = row && w.field ? row.data[w.field] : undefined;
    return (
      <div className="flex h-full flex-col justify-center">
        <div className="text-3xl font-semibold tabular-nums">{v === undefined ? "–" : typeof v === "number" ? +v.toFixed(2) : String(v)}<span className="ml-1 text-base font-normal text-slate-400">{unit}</span></div>
        <div className="mt-1 text-xs text-slate-400">{w.field} · {row ? timeAgo(row.ts) : "no data"}</div>
      </div>
    );
  }
  if (w.type === "gauge") {
    const row = pickLatest(live, w);
    const v = row && w.field ? Number(row.data[w.field]) : NaN;
    const min = w.min ?? 0, max = w.max ?? 100;
    const pct = Number.isFinite(v) ? Math.min(1, Math.max(0, (v - min) / (max - min || 1))) : 0;
    const a = Math.PI * (1 - pct);
    return (
      <div className="flex h-full flex-col items-center justify-center">
        <svg viewBox="0 0 120 70" className="w-full max-w-[200px]">
          <path d="M10 60 A50 50 0 0 1 110 60" fill="none" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
          {pct > 0 && <path d={`M10 60 A50 50 0 0 1 ${60 + 50 * Math.cos(a)} ${60 - 50 * Math.sin(a)}`} fill="none" stroke="#2f7cf6" strokeWidth="10" strokeLinecap="round" />}
          <text x="60" y="55" textAnchor="middle" fontSize="16" fontWeight="600" fill="#0f172a">{Number.isFinite(v) ? +v.toFixed(1) : "–"}</text>
        </svg>
        <div className="text-xs text-slate-400">{w.field} {unit && `(${unit})`} · {min}–{max}</div>
      </div>
    );
  }
  if (w.type === "status") {
    const row = pickLatest(live, w);
    const limitMs = (w.rangeMin ?? 5) * 60_000;
    const online = row && live && +new Date(live.now) - +new Date(row.ts) < limitMs;
    return (
      <div className="flex h-full items-center gap-3">
        <span className={`h-4 w-4 rounded-full ${online ? "bg-emerald-500 shadow-[0_0_0_4px] shadow-emerald-100" : "bg-slate-300"}`} />
        <div>
          <div className="font-semibold">{online ? "Online" : "Offline"}</div>
          <div className="text-xs text-slate-400">{w.deviceId || "any device"} · {row ? timeAgo(row.ts) : "never"}</div>
        </div>
      </div>
    );
  }
  if (w.type === "table") {
    const rows = live?.latest.filter((l) => l.streamId === stream.id) ?? [];
    const cols = w.fields?.length ? w.fields : stream.fields.slice(0, 5).map((f) => f.key);
    return (
      <div className="h-full overflow-auto">
        <table className="table">
          <thead><tr><th>Device</th>{cols.map((c) => <th key={c}>{c}</th>)}<th>Seen</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.deviceId}>
                <td className="font-mono text-xs">{r.deviceId || "–"}</td>
                {cols.map((c) => <td key={c} className="font-mono text-xs">{typeof r.data[c] === "number" ? +(r.data[c] as number).toFixed(2) : String(r.data[c] ?? "")}</td>)}
                <td className="text-xs text-slate-400">{timeAgo(r.ts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return <LineWidget w={w} stream={stream} />;
}

function LineWidget({ w, stream }: { w: Widget; stream: StreamRow }) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const fields = useMemo(() => (w.fields?.length ? w.fields : w.field ? [w.field] : stream.fields.filter((f) => f.type === "number" || f.type === "integer").slice(0, 2).map((f) => f.key)), [w, stream]);
  useEffect(() => {
    const load = () => {
      const p = new URLSearchParams({ limit: "3000", order: "asc", from: new Date(Date.now() - (w.rangeMin ?? 60) * 60_000).toISOString() });
      if (w.deviceId) p.set("device", w.deviceId);
      api<HistoryRow[]>(`/api/admin/streams/${stream.id}/data?${p}`).then(setRows).catch(() => {});
    };
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [w.rangeMin, w.deviceId, stream.id]);
  return <TimeChart rows={rows} fields={fields} height="100%" />;
}

function WidgetForm({ w, streams, live, onClose, onSave }: { w: Widget; streams: StreamRow[]; live: Live | null; onClose: () => void; onSave: (w: Widget) => void }) {
  const [f, setF] = useState<Widget>(w);
  const stream = streams.find((s) => s.id === f.streamId);
  const devices = Array.from(new Set(live?.latest.filter((l) => l.streamId === f.streamId).map((l) => l.deviceId) ?? []));
  const fields = stream?.fields ?? [];
  const numeric = fields.filter((x) => x.type === "number" || x.type === "integer");

  return (
    <Modal open onClose={onClose} title="Widget">
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map((t) => (
            <button key={t.id} type="button" onClick={() => setF({ ...f, type: t.id })} className={`rounded-lg border px-2 py-2 text-xs ${f.type === t.id ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-200"}`}>{t.label}</button>
          ))}
        </div>
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        {f.type === "text" ? (
          <Field label="Text"><textarea className="input" rows={4} value={f.text ?? ""} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>
        ) : (
          <>
            <Field label="Data stream">
              <select className="input" value={f.streamId ?? ""} onChange={(e) => setF({ ...f, streamId: e.target.value, field: undefined, fields: undefined })}>
                {streams.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.source})</option>)}
              </select>
            </Field>
            <Field label="Device">
              <select className="input" value={f.deviceId ?? ""} onChange={(e) => setF({ ...f, deviceId: e.target.value || undefined })}>
                <option value="">{f.type === "table" ? "All devices" : "Any device (newest)"}</option>
                {devices.map((d) => <option key={d} value={d}>{d || "(no id)"}</option>)}
              </select>
            </Field>
            {(f.type === "value" || f.type === "gauge") && (
              <Field label="Field">
                <select className="input" value={f.field ?? ""} onChange={(e) => setF({ ...f, field: e.target.value })}>
                  <option value="">Choose…</option>
                  {(f.type === "gauge" ? numeric : fields).map((x) => <option key={x.key}>{x.key}</option>)}
                </select>
              </Field>
            )}
            {(f.type === "line" || f.type === "table") && (
              <div>
                <span className="label">Fields</span>
                <div className="flex flex-wrap gap-2">
                  {(f.type === "line" ? numeric : fields).map((x) => (
                    <label key={x.key} className="flex items-center gap-1 rounded bg-slate-50 px-2 py-1 text-xs">
                      <input type="checkbox" checked={f.fields?.includes(x.key) ?? false} onChange={(e) => setF({ ...f, fields: e.target.checked ? [...(f.fields ?? []), x.key] : (f.fields ?? []).filter((k) => k !== x.key) })} /> {x.key}
                    </label>
                  ))}
                </div>
              </div>
            )}
            {f.type === "line" && (
              <Field label="Time range">
                <select className="input" value={f.rangeMin ?? 60} onChange={(e) => setF({ ...f, rangeMin: Number(e.target.value) })}>
                  {[[15, "15 minutes"], [60, "1 hour"], [360, "6 hours"], [1440, "24 hours"], [10080, "7 days"], [43200, "30 days"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </Field>
            )}
            {f.type === "status" && (
              <Field label="Offline after (minutes without data)"><input className="input" type="number" value={f.rangeMin ?? 5} onChange={(e) => setF({ ...f, rangeMin: Number(e.target.value) })} /></Field>
            )}
            {f.type === "gauge" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Min"><input className="input" type="number" value={f.min ?? 0} onChange={(e) => setF({ ...f, min: Number(e.target.value) })} /></Field>
                <Field label="Max"><input className="input" type="number" value={f.max ?? 100} onChange={(e) => setF({ ...f, max: Number(e.target.value) })} /></Field>
              </div>
            )}
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => onSave(f)} disabled={f.type !== "text" && !f.streamId}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
