"use client";

import type { TestStep } from "@/db/schema";

const uid = () => Math.random().toString(36).slice(2, 9);

export const STEP_PRESETS: { label: string; steps: Omit<TestStep, "id">[] }[] = [
  {
    label: "Wait for boot message",
    steps: [{ type: "expect", label: "Device booted", pattern: "READY|ready|Boot", timeoutMs: 8000 }],
  },
  {
    label: "Wi-Fi provisioning",
    steps: [
      { type: "send", label: "Send Wi-Fi details", text: '{"cmd":"wifi","ssid":"{{ssid}}","pass":"{{password}}"}' },
      { type: "expect", label: "Wi-Fi connected", pattern: "WIFI_OK(?:\\s+(?<ip>[\\d.]+))?", timeoutMs: 20000 },
    ],
  },
  {
    label: "Self test",
    steps: [
      { type: "send", label: "Run self test", text: "TEST" },
      { type: "expect", label: "Self test passed", pattern: "TEST_OK", timeoutMs: 10000 },
    ],
  },
  {
    label: "Read firmware version",
    steps: [
      { type: "send", label: "Ask version", text: "VERSION" },
      { type: "expect", label: "Version reply", pattern: "VERSION\\s+(?<version>\\S+)", timeoutMs: 5000, critical: false },
    ],
  },
];

export function TestStepsEditor({ steps, onChange }: { steps: TestStep[]; onChange: (s: TestStep[]) => void }) {
  const set = (i: number, patch: Partial<TestStep>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const n = [...steps];
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        These steps run over the serial port after flashing. <b>Send</b> writes a line to the device, <b>Expect</b> waits for a line that matches a
        regular expression, <b>Delay</b> waits. Use <code className="rounded bg-slate-100 px-1">{"{{name}}"}</code> in text for values the operator types
        (for example <code className="rounded bg-slate-100 px-1">{"{{ssid}}"}</code>); <code className="rounded bg-slate-100 px-1">{"{{mac}}"}</code> is filled
        in automatically. Named groups like <code className="rounded bg-slate-100 px-1">{"(?<ip>...)"}</code> are saved in the flash log.
      </p>
      {steps.map((s, i) => (
        <div key={s.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-5 text-xs font-semibold text-slate-400">{i + 1}</span>
            <select className="input w-28" value={s.type} onChange={(e) => set(i, { type: e.target.value as TestStep["type"] })}>
              <option value="send">Send</option>
              <option value="expect">Expect</option>
              <option value="delay">Delay</option>
            </select>
            <input className="input min-w-40 flex-1" placeholder="Step name" value={s.label ?? ""} onChange={(e) => set(i, { label: e.target.value })} />
            <button type="button" className="btn-ghost btn-sm" onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => onChange(steps.filter((_, j) => j !== i))}>Remove</button>
          </div>
          <div className="mt-2 grid gap-2 pl-7 sm:grid-cols-[1fr_140px_auto]">
            {s.type === "send" && (
              <input className="input font-mono text-xs" placeholder='Text to send, e.g. {"cmd":"wifi","ssid":"{{ssid}}"}' value={s.text ?? ""} onChange={(e) => set(i, { text: e.target.value })} />
            )}
            {s.type === "expect" && (
              <input className="input font-mono text-xs" placeholder="Regex to wait for, e.g. WIFI_OK (?<ip>[\d.]+)" value={s.pattern ?? ""} onChange={(e) => set(i, { pattern: e.target.value })} />
            )}
            {s.type === "delay" && <div className="text-xs text-slate-500 sm:self-center">Wait before the next step</div>}
            {s.type !== "send" && (
              <input className="input text-xs" type="number" placeholder="Timeout ms" value={s.timeoutMs ?? ""} onChange={(e) => set(i, { timeoutMs: Number(e.target.value) || undefined })} />
            )}
            {s.type === "expect" && (
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" checked={s.critical !== false} onChange={(e) => set(i, { critical: e.target.checked })} /> Must pass
              </label>
            )}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...steps, { id: uid(), type: "expect", label: "", pattern: "", timeoutMs: 5000 }])}>
          + Add step
        </button>
        {STEP_PRESETS.map((p) => (
          <button key={p.label} type="button" className="btn-ghost btn-sm border border-dashed border-slate-300" onClick={() => onChange([...steps, ...p.steps.map((s) => ({ ...s, id: uid() }))])}>
            + {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
