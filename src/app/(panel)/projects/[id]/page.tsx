"use client";

import dynamic from "next/dynamic";

const Dashboard = dynamic(() => import("@/components/Dashboard"), { ssr: false, loading: () => <div className="text-sm text-slate-500">Loading dashboard…</div> });

export default function ProjectHome() {
  return <Dashboard />;
}
