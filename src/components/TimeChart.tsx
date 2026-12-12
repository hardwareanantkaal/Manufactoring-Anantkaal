"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { HistoryRow } from "@/lib/types";

export const SERIES_COLORS = ["#2f7cf6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#64748b"];

/** Line chart of numeric fields over time. Rows can be in any order. */
export function TimeChart({ rows, fields, height = 260, showLegend = true }: { rows: HistoryRow[]; fields: string[]; height?: number | `${number}%`; showLegend?: boolean }) {
  const data = [...rows]
    .sort((a, b) => +new Date(a.ts) - +new Date(b.ts))
    .map((r) => {
      const o: Record<string, number | string> = { t: +new Date(r.ts) };
      for (const f of fields) if (typeof r.data[f] === "number") o[f] = r.data[f] as number;
      return o;
    });
  const spanMs = data.length > 1 ? (data[data.length - 1].t as number) - (data[0].t as number) : 0;
  const fmt = (t: number) => {
    const d = new Date(t);
    return spanMs > 36 * 3600_000 ? d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: spanMs < 600_000 ? "2-digit" : undefined });
  };
  if (!data.length) return <div className="flex h-full min-h-24 items-center justify-center text-sm text-slate-400">No data in this range</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="#eef2f7" vertical={false} />
        <XAxis dataKey="t" type="number" scale="time" domain={spanMs > 0 ? ["dataMin", "dataMax"] : [(data[0].t as number) - 60_000, (data[0].t as number) + 60_000]} tickFormatter={fmt} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={40} />
        <YAxis tick={{ fontSize: 11, fill: "#64748b" }} width={48} domain={["auto", "auto"]} />
        <Tooltip labelFormatter={(t) => new Date(t as number).toLocaleString()} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
        {showLegend && fields.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        {fields.map((f, i) => (
          <Line key={f} type="monotone" dataKey={f} stroke={SERIES_COLORS[i % SERIES_COLORS.length]} strokeWidth={2} dot={data.length < 40} isAnimationActive={false} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
