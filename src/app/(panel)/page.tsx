"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, timeAgo } from "@/lib/client";
import { Empty, ErrorText, Field, Modal, PageHeader } from "@/components/ui";

interface Row {
  id: string; name: string; slug: string; description: string; color: string;
  firmwareCount: number; streamCount: number; flashedCount: number; lastActivity: string | null;
}

const COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#dc2626", "#0891b2", "#db2777", "#475569"];

export default function ProjectsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", slug: "", description: "", color: COLORS[0] });
  const [error, setError] = useState("");

  const load = () => api<Row[]>("/api/admin/projects").then(setRows);
  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const p = await api<{ id: string }>("/api/admin/projects", { method: "POST", json: form });
      window.location.href = `/projects/${p.id}`;
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <PageHeader
        title="Projects"
        sub="Each project has a Flash Station for production and an API section for developers."
        actions={<button className="btn-primary" onClick={() => setOpen(true)}>+ New project</button>}
      />
      {rows === null ? (
        <div className="text-sm text-slate-500">Loading…</div>
      ) : rows.length === 0 ? (
        <Empty title="No projects yet" text="Create your first project to upload firmware, flash devices and build custom APIs." action={<button className="btn-primary" onClick={() => setOpen(true)}>Create a project</button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="card group p-5 transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 h-9 w-9 shrink-0 rounded-lg" style={{ background: p.color }} />
                <div className="min-w-0">
                  <div className="truncate font-semibold group-hover:text-brand-700">{p.name}</div>
                  <div className="truncate font-mono text-xs text-slate-400">/{p.slug}</div>
                </div>
              </div>
              {p.description && <p className="mt-3 line-clamp-2 text-sm text-slate-600">{p.description}</p>}
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Stat n={p.firmwareCount} label="Firmware" />
                <Stat n={p.flashedCount} label="Flashed" />
                <Stat n={p.streamCount} label="APIs/MQTT" />
              </div>
              <div className="mt-3 text-xs text-slate-400">Last data: {timeAgo(p.lastActivity)}</div>
            </Link>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="New project">
        <form onSubmit={create} className="space-y-3">
          <Field label="Project name">
            <input className="input" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Smart Lock v2" required />
          </Field>
          <Field label="URL name (used in API URLs)" hint="Leave empty to create it from the name. Example: smart-lock-v2">
            <input className="input font-mono" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="smart-lock-v2" />
          </Field>
          <Field label="Description">
            <textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <div>
            <span className="label">Colour</span>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button type="button" key={c} onClick={() => setForm({ ...form, color: c })} className={`h-7 w-7 rounded-md ring-offset-2 ${form.color === c ? "ring-2 ring-slate-900" : ""}`} style={{ background: c }} />
              ))}
            </div>
          </div>
          <ErrorText error={error} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary">Create project</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-lg bg-slate-50 py-2">
      <div className="text-lg font-semibold">{n}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}
