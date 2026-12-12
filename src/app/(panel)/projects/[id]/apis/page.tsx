"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, timeAgo } from "@/lib/client";
import type { StreamRow } from "@/lib/types";
import { useProject } from "@/components/ProjectContext";
import { StreamEditor, STORAGE_TEXT } from "@/components/StreamEditor";
import { Badge, Empty, PageHeader } from "@/components/ui";

export default function ApisPage() {
  const { project } = useProject();
  const [rows, setRows] = useState<StreamRow[] | null>(null);
  const [create, setCreate] = useState<"http" | "mqtt" | null>(null);

  const load = () => api<StreamRow[]>(`/api/admin/projects/${project.id}/streams`).then(setRows);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  return (
    <>
      <PageHeader
        title="APIs & MQTT"
        sub="Create custom HTTP endpoints and MQTT topics with your own JSON format. Incoming data is checked and stored the way you choose."
        actions={
          <>
            <button className="btn-secondary" onClick={() => setCreate("mqtt")}>+ MQTT topic</button>
            <button className="btn-primary" onClick={() => setCreate("http")}>+ API endpoint</button>
          </>
        }
      />
      {rows === null ? (
        <div className="text-sm text-slate-500">Loading…</div>
      ) : rows.length === 0 ? (
        <Empty title="No endpoints yet" text="An endpoint gets its own URL like /api/v1/<project>/telemetry. An MQTT topic listens on your broker." action={<button className="btn-primary" onClick={() => setCreate("http")}>Create an endpoint</button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((s) => (
            <Link key={s.id} href={`/projects/${project.id}/apis/${s.id}`} className="card p-4 transition hover:shadow-md">
              <div className="flex items-center gap-2">
                <Badge tone={s.source === "http" ? "blue" : "purple"}>{s.source === "http" ? "HTTP" : "MQTT"}</Badge>
                <span className="font-semibold">{s.name}</span>
                {!s.enabled && <Badge tone="red">Disabled</Badge>}
                <span className="ml-auto text-xs text-slate-400">{timeAgo(s.lastMessageAt)}</span>
              </div>
              <div className="mt-2 truncate font-mono text-xs text-slate-600">{s.source === "http" ? `POST /api/v1/${project.slug}/${s.path}` : s.topic}</div>
              <div className="mt-2 flex flex-wrap gap-1">
                {s.fields.slice(0, 8).map((f) => <span key={f.key} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{f.key}</span>)}
              </div>
              <div className="mt-3 text-xs text-slate-500">{STORAGE_TEXT[s.storage.mode]}{s.storage.mode === "average" || s.storage.mode === "sample" ? ` · every ${Math.round(s.storage.intervalSec / 60) || s.storage.intervalSec + "s"} min` : ""} · {s.messageCount} messages</div>
            </Link>
          ))}
        </div>
      )}
      {create && (
        <StreamEditor projectId={project.id} projectSlug={project.slug} source={create} onClose={() => setCreate(null)}
          onSaved={(s) => { setCreate(null); window.location.href = `/projects/${project.id}/apis/${s.id}`; }} />
      )}
    </>
  );
}
