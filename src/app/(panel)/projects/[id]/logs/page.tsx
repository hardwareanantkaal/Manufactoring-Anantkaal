"use client";

import { useEffect, useState } from "react";
import { api, fmtTime } from "@/lib/client";
import type { FlashLogRow } from "@/lib/types";
import { useProject } from "@/components/ProjectContext";
import { Badge, Modal, PageHeader } from "@/components/ui";

export default function LogsPage() {
  const { project } = useProject();
  const [rows, setRows] = useState<FlashLogRow[]>([]);
  const [stats, setStats] = useState({ today: 0, todayOk: 0, total: 0, totalOk: 0 });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<FlashLogRow | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api<{ rows: FlashLogRow[]; stats: typeof stats }>(`/api/admin/projects/${project.id}/flash-logs?limit=500&q=${encodeURIComponent(q)}`).then((r) => {
        setRows(r.rows);
        setStats(r.stats);
      });
    }, 250);
    return () => clearTimeout(t);
  }, [project.id, q]);

  return (
    <>
      <PageHeader
        title="Flash log"
        sub={`${stats.totalOk} of ${stats.total} devices passed · ${stats.todayOk} passed today`}
        actions={<a className="btn-secondary" href={`/api/admin/projects/${project.id}/flash-logs?format=csv&limit=5000&q=${encodeURIComponent(q)}`}>Download CSV</a>}
      />
      <input className="input mb-4 max-w-sm" placeholder="Search MAC, firmware or status…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Time</th><th>MAC</th><th>Chip</th><th>Firmware</th><th>Status</th><th>Captured</th><th>Operator</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-xs text-slate-500">{fmtTime(r.createdAt)}</td>
                <td className="font-mono text-xs">{r.mac || "–"}</td>
                <td className="text-xs">{r.chip}</td>
                <td className="text-xs">{r.firmwareLabel}</td>
                <td><Badge tone={r.status === "success" ? "green" : r.status === "test_failed" ? "amber" : "red"}>{r.status.replace("_", " ")}</Badge></td>
                <td className="font-mono text-xs">{Object.entries(r.captured).map(([k, v]) => `${k}=${v}`).join(" ")}</td>
                <td className="text-xs">{r.operator}</td>
                <td><button className="btn-ghost btn-sm" onClick={() => setOpen(r)}>Details</button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-sm text-slate-400">No entries.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && (
        <Modal open onClose={() => setOpen(null)} title={`Device ${open.mac || ""}`} wide>
          <div className="mb-3 space-y-1">
            {open.testResults.map((t, i) => (
              <div key={i} className="text-sm"><span className={t.ok ? "text-emerald-600" : "text-red-600"}>{t.ok ? "✓" : "✕"}</span> {t.label} <span className="font-mono text-xs text-slate-500">{t.detail}</span></div>
            ))}
          </div>
          <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">{open.log || "No log"}</pre>
        </Modal>
      )}
    </>
  );
}
