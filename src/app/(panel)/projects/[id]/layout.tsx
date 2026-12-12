"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { ProjectCtx, type ProjectData } from "@/components/ProjectContext";

const TABS = [
  { href: "", label: "Dashboard" },
  { href: "/flash", label: "Flash Station" },
  { href: "/firmware", label: "Firmware" },
  { href: "/logs", label: "Flash log" },
  { href: "/apis", label: "APIs & MQTT" },
  { href: "/data", label: "Data" },
  { href: "/settings", label: "Settings & keys" },
];

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  const [project, setProject] = useState<ProjectData | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setProject(await api<ProjectData>(`/api/admin/projects/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    let alive = true;
    api<ProjectData>(`/api/admin/projects/${id}`)
      .then((p) => alive && setProject(p))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) return <div className="text-sm text-red-600">{error}</div>;
  if (!project) return <div className="text-sm text-slate-500">Loading…</div>;

  const base = `/projects/${id}`;
  return (
    <ProjectCtx.Provider value={{ project, reload }}>
      <div className="mb-4 flex items-center gap-3">
        <div className="h-8 w-8 rounded-lg" style={{ background: project.color }} />
        <div>
          <div className="text-lg font-semibold leading-tight">{project.name}</div>
          <div className="font-mono text-xs text-slate-400">/{project.slug}</div>
        </div>
      </div>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => {
          const href = base + t.href;
          const active = t.href === "" ? path === base : path.startsWith(href);
          return (
            <Link
              key={t.href}
              href={href}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${active ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
      {children}
    </ProjectCtx.Provider>
  );
}
