"use client";
/// <reference types="w3c-web-serial" />

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ESPLoader, Transport } from "esptool-js";
import type { TestStep } from "@/db/schema";
import { api, fmtBytes, hex, timeAgo } from "@/lib/client";
import { chipIdFromName, chipLabel } from "@/lib/chips";
import { SerialSession, fillVariables, portLabel, sleep, stepVariables, webSerialSupported } from "@/lib/serial";
import type { FirmwareRow, FlashLogRow } from "@/lib/types";
import { useProject } from "./ProjectContext";
import { Badge, Empty } from "./ui";
import Link from "next/link";

type Stage = "idle" | "connecting" | "flashing" | "testing" | "done" | "error";
interface StepResult { label: string; ok: boolean; detail?: string; skipped?: boolean }

const fileCache = new Map<string, Uint8Array>();

export default function FlashStation() {
  const { project } = useProject();
  const [firmwares, setFirmwares] = useState<FirmwareRow[] | null>(null);
  const [fwId, setFwId] = useState("");
  const [vars, setVars] = useState<Record<string, string>>(() => JSON.parse(localStorage.getItem(`fs:${project.id}:vars`) ?? "{}"));
  const [operator, setOperator] = useState(() => localStorage.getItem("fs:operator") ?? "");
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("Connect a device and press Start.");
  const [chip, setChip] = useState("");
  const [mac, setMac] = useState("");
  const [results, setResults] = useState<StepResult[]>([]);
  const [captured, setCaptured] = useState<Record<string, string>>({});
  const [skipTests, setSkipTests] = useState(false);
  const [ignoreChip, setIgnoreChip] = useState(false);
  const [autoNext, setAutoNext] = useState(false);
  const [recent, setRecent] = useState<FlashLogRow[]>([]);
  const [stats, setStats] = useState({ today: 0, todayOk: 0, total: 0, totalOk: 0 });
  const [monitor, setMonitor] = useState<SerialSession | null>(null);
  const [monitorInput, setMonitorInput] = useState("");
  const [monitorBaud, setMonitorBaud] = useState(115200);

  const termRef = useRef<HTMLPreElement>(null);
  const logRef = useRef("");
  const busyRef = useRef(false);
  const startRef = useRef<() => void>(() => {});

  const fw = firmwares?.find((f) => f.id === fwId);
  const variables = useMemo(() => stepVariables(fw?.testSteps.filter((s) => s.type === "send").map((s) => s.text) ?? []), [fw]);
  const supported = webSerialSupported();

  const loadLogs = useCallback(async () => {
    const r = await api<{ rows: FlashLogRow[]; stats: typeof stats }>(`/api/admin/projects/${project.id}/flash-logs?limit=12`);
    setRecent(r.rows);
    setStats(r.stats);
  }, [project.id]);

  useEffect(() => {
    api<FirmwareRow[]>(`/api/admin/projects/${project.id}/firmwares`).then((list) => {
      setFirmwares(list);
      const saved = localStorage.getItem(`fs:${project.id}:fw`);
      setFwId(list.find((f) => f.id === saved)?.id ?? list.find((f) => f.isDefault)?.id ?? list[0]?.id ?? "");
    });
    // loadLogs only sets state after its fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadLogs();
  }, [project.id, loadLogs]);

  useEffect(() => {
    if (fwId) localStorage.setItem(`fs:${project.id}:fw`, fwId);
  }, [fwId, project.id]);
  useEffect(() => {
    localStorage.setItem(`fs:${project.id}:vars`, JSON.stringify(vars));
  }, [vars, project.id]);
  useEffect(() => {
    localStorage.setItem("fs:operator", operator);
  }, [operator]);

  // Auto mode: start as soon as a known USB serial device is plugged in.
  useEffect(() => {
    if (!supported || !autoNext) return;
    const onConnect = () => {
      if (!busyRef.current) setTimeout(() => startRef.current(), 800);
    };
    navigator.serial.addEventListener("connect", onConnect);
    return () => navigator.serial.removeEventListener("connect", onConnect);
  }, [autoNext, supported]);

  function term(text: string, newline = true) {
    logRef.current += text + (newline ? "\n" : "");
    if (logRef.current.length > 300_000) logRef.current = logRef.current.slice(-200_000);
    const el = termRef.current;
    if (el) {
      el.textContent = logRef.current;
      el.scrollTop = el.scrollHeight;
    }
  }

  async function pickPort(): Promise<SerialPort> {
    const granted = await navigator.serial.getPorts();
    if (granted.length === 1) return granted[0];
    return navigator.serial.requestPort();
  }

  async function getFiles(f: FirmwareRow) {
    const out: { data: Uint8Array; address: number }[] = [];
    for (const file of f.files) {
      let data = fileCache.get(file.id);
      if (!data) {
        const res = await fetch(`/api/admin/firmwares/${f.id}/files/${file.id}`);
        if (!res.ok) throw new Error(`Could not download ${file.filename}`);
        data = new Uint8Array(await res.arrayBuffer());
        fileCache.set(file.id, data);
      }
      out.push({ data, address: file.offset });
    }
    return out;
  }

  async function runTests(port: SerialPort, f: FirmwareRow, macAddr: string, reset: boolean) {
    const steps: TestStep[] = f.testSteps;
    const res: StepResult[] = [];
    const caps: Record<string, string> = {};
    const session = new SerialSession(port, (t) => term(t, false));
    term(`\n--- Serial tests at ${f.monitorBaud} baud ---`);
    await session.open(f.monitorBaud, reset);
    let failed = false;
    try {
      let mark = 0;
      for (const s of steps) {
        const label = s.label || (s.type === "send" ? `Send ${s.text}` : s.type === "expect" ? `Wait for ${s.pattern}` : "Delay");
        if (failed) {
          res.push({ label, ok: false, skipped: true, detail: "Skipped" });
          continue;
        }
        setStatus(`Test: ${label}`);
        try {
          if (s.type === "delay") {
            await sleep(s.timeoutMs ?? 1000);
            res.push({ label, ok: true });
          } else if (s.type === "send") {
            const text = fillVariables(s.text ?? "", { ...vars, mac: macAddr });
            mark = session.lineCount;
            await session.write(text);
            term(`> ${text.replace(/("pass(word)?"\s*:\s*")[^"]*/gi, "$1••••")}`);
            res.push({ label, ok: true });
          } else {
            const m = await session.waitFor(new RegExp(s.pattern ?? ".*"), s.timeoutMs ?? 5000, mark);
            mark = session.lineCount;
            if (m.groups) for (const [k, v] of Object.entries(m.groups)) if (v !== undefined) caps[k] = v;
            res.push({ label, ok: true, detail: m[0].slice(0, 120) });
          }
        } catch (e) {
          const critical = s.critical !== false;
          res.push({ label, ok: false, detail: (e as Error).message });
          if (critical) failed = true;
        }
        setResults([...res]);
        setCaptured({ ...caps });
      }
    } finally {
      await session.close();
    }
    return { res, caps, failed };
  }

  async function start(mode: "flash" | "test" | "info" = "flash") {
    if (busyRef.current || !fw && mode !== "info") return;
    busyRef.current = true;
    if (monitor) {
      await monitor.close();
      setMonitor(null);
    }
    const t0 = performance.now();
    logRef.current = "";
    term(`=== ${new Date().toLocaleString()} · ${mode === "flash" ? `${fw?.name} v${fw?.version}` : mode} ===`);
    setResults([]);
    setCaptured({});
    setProgress(0);
    setChip("");
    setMac("");
    setStage("connecting");
    setStatus("Choose the serial port…");

    let transport: Transport | null = null;
    let port: SerialPort | null = null;
    let macAddr = "";
    let chipName = "";
    let flashed = false;
    let stepRes: StepResult[] = [];
    let caps: Record<string, string> = {};
    let finalStatus: "success" | "failed" | "test_failed" = "failed";

    try {
      port = await pickPort();
      term(`Port: ${portLabel(port)}`);
      if (mode !== "test") {
        const { ESPLoader, Transport } = await import("esptool-js");
        transport = new Transport(port, false);
        const loader: ESPLoader = new ESPLoader({
          transport,
          baudrate: fw?.flashBaud ?? 115200,
          romBaudrate: 115200,
          terminal: { clean: () => {}, writeLine: (d) => term(d), write: (d) => term(d, false) },
        });
        setStatus("Connecting to the chip (hold BOOT if it does not connect)…");
        chipName = await loader.main();
        setChip(chipName);
        macAddr = (await loader.chip.readMac(loader)).toUpperCase();
        setMac(macAddr);
        term(`Chip: ${chipName} · MAC: ${macAddr}`);

        const detected = chipIdFromName(chipName);
        if (mode === "flash" && fw && detected !== fw.chip && !ignoreChip) {
          throw new Error(`This is a ${chipName}, but the firmware is for ${chipLabel(fw.chip)}. Tick "Ignore chip check" to flash anyway.`);
        }

        if (mode === "flash" && fw) {
          setStage("flashing");
          setStatus("Downloading firmware…");
          const files = await getFiles(fw);
          const total = files.reduce((a, f) => a + f.data.length, 0);
          const before = files.map((_, i) => files.slice(0, i).reduce((a, f) => a + f.data.length, 0));
          setStatus(fw.eraseAll ? "Erasing and writing flash…" : "Writing flash…");
          await loader.writeFlash({
            fileArray: files,
            flashMode: "keep",
            flashFreq: "keep",
            flashSize: "keep",
            eraseAll: fw.eraseAll,
            compress: true,
            reportProgress: (i, written, size) => {
              const done = before[i] + (written / Math.max(size, 1)) * files[i].data.length;
              setProgress(Math.min(100, Math.round((done / total) * 100)));
            },
          });
          setProgress(100);
          flashed = true;
          term("Flash written. Resetting device…");
        }
        await loader.after("hard_reset");
        await transport.disconnect();
        transport = null;
      }

      if (mode !== "info" && fw && fw.testSteps.length && !skipTests) {
        setStage("testing");
        const r = await runTests(port, fw, macAddr, mode === "test");
        stepRes = r.res;
        caps = r.caps;
        if (r.caps.mac && !macAddr) {
          macAddr = r.caps.mac.toUpperCase();
          setMac(macAddr);
        }
        finalStatus = r.failed ? "test_failed" : "success";
      } else {
        finalStatus = "success";
      }

      setStage(finalStatus === "success" ? "done" : "error");
      setStatus(
        finalStatus === "success"
          ? mode === "info" ? "Chip info read." : "Done. Unplug this device and connect the next one."
          : "Flashed, but a serial test failed.",
      );
    } catch (e) {
      const msg = (e as Error).message || String(e);
      if (/No port selected|requestPort/i.test(msg)) {
        setStage("idle");
        setStatus("No port selected.");
        busyRef.current = false;
        return;
      }
      term(`ERROR: ${msg}`);
      setStage("error");
      setStatus(msg);
      finalStatus = flashed ? "test_failed" : "failed";
    } finally {
      try {
        await transport?.disconnect();
      } catch {}
      busyRef.current = false;
    }

    if (mode !== "info" && fw) {
      await api(`/api/admin/projects/${project.id}/flash-logs`, {
        method: "POST",
        json: {
          firmwareId: fw.id,
          firmwareLabel: `${fw.name} v${fw.version}${mode === "test" ? " (test only)" : ""}`,
          mac: macAddr,
          chip: chipName,
          status: finalStatus,
          durationMs: performance.now() - t0,
          testResults: stepRes,
          captured: caps,
          log: logRef.current,
          operator,
        },
      }).catch(() => {});
      loadLogs();
    }
  }
  useEffect(() => {
    startRef.current = () => start("flash");
  });

  async function openMonitor() {
    try {
      const port = await pickPort();
      const s = new SerialSession(port, (t) => term(t, false));
      logRef.current = "";
      term(`--- Serial monitor ${portLabel(port)} @ ${monitorBaud} ---`);
      await s.open(monitorBaud, true);
      setMonitor(s);
    } catch (e) {
      term(`ERROR: ${(e as Error).message}`);
    }
  }

  if (!supported) {
    return (
      <Empty
        title="This browser cannot use the serial port"
        text="The Flash Station uses Web Serial, which works in Google Chrome or Microsoft Edge on a computer. Open this page in Chrome or Edge."
      />
    );
  }
  if (firmwares && firmwares.length === 0) {
    return <Empty title="No firmware to flash" text="Upload a .bin file in the Firmware tab first." action={<Link className="btn-primary" href={`/projects/${project.id}/firmware`}>Go to Firmware</Link>} />;
  }

  const busy = stage === "connecting" || stage === "flashing" || stage === "testing";
  const tone = stage === "done" ? "bg-emerald-50 border-emerald-200" : stage === "error" ? "bg-red-50 border-red-200" : "bg-white border-slate-200";

  return (
    <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
      <div className="space-y-4">
        <div className="card space-y-3 p-4">
          <div className="text-sm font-semibold">Firmware</div>
          <select className="input" value={fwId} onChange={(e) => setFwId(e.target.value)} disabled={busy}>
            {firmwares?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} v{f.version} · {chipLabel(f.chip)}{f.isDefault ? " (default)" : ""}
              </option>
            ))}
          </select>
          {fw && (
            <div className="space-y-0.5 font-mono text-xs text-slate-500">
              {fw.files.map((x) => <div key={x.id}>{x.filename} @ {hex(x.offset)} · {fmtBytes(x.size)}</div>)}
              <div>Flash {fw.flashBaud} baud · monitor {fw.monitorBaud} baud{fw.eraseAll ? " · erase all" : ""}</div>
            </div>
          )}
          {fw?.chip === "stm32" && <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">STM32 flashing is not available yet. This firmware is stored for version tracking only.</div>}
        </div>

        {variables.length > 0 && (
          <div className="card space-y-2 p-4">
            <div className="text-sm font-semibold">Values sent to the device</div>
            {variables.map((v) => (
              <label key={v} className="block">
                <span className="label">{v}</span>
                <input className="input" type={/pass/i.test(v) ? "password" : "text"} value={vars[v] ?? ""} onChange={(e) => setVars({ ...vars, [v]: e.target.value })} disabled={busy} />
              </label>
            ))}
          </div>
        )}

        <div className="card space-y-2 p-4 text-sm">
          <label className="block">
            <span className="label">Operator name (saved in the log)</span>
            <input className="input" value={operator} onChange={(e) => setOperator(e.target.value)} />
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} /> Start automatically when a device is plugged in</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={skipTests} onChange={(e) => setSkipTests(e.target.checked)} /> Skip serial tests</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={ignoreChip} onChange={(e) => setIgnoreChip(e.target.checked)} /> Ignore chip check</label>
        </div>

        <div className="card grid grid-cols-2 gap-3 p-4 text-center">
          <div><div className="text-2xl font-semibold text-emerald-600">{stats.todayOk}</div><div className="text-xs text-slate-500">Passed today</div></div>
          <div><div className="text-2xl font-semibold text-red-600">{stats.today - stats.todayOk}</div><div className="text-xs text-slate-500">Failed today</div></div>
        </div>
      </div>

      <div className="space-y-4">
        <div className={`card border p-5 ${tone}`}>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary px-6 py-3 text-base" onClick={() => start("flash")} disabled={busy || !fw || fw.chip === "stm32"}>
              {busy ? "Working…" : "▶ Start flashing"}
            </button>
            <button className="btn-secondary" onClick={() => start("test")} disabled={busy || !fw || !fw.testSteps.length}>Run tests only</button>
            <button className="btn-secondary" onClick={() => start("info")} disabled={busy}>Read chip & MAC</button>
          </div>
          <div className="mt-4 text-sm font-medium">{status}</div>
          {(stage === "flashing" || progress > 0) && (
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            <div><span className="text-slate-500">Chip:</span> <b>{chip || "–"}</b></div>
            <div><span className="text-slate-500">MAC:</span> <b className="font-mono">{mac || "–"}</b></div>
            {Object.entries(captured).map(([k, v]) => <div key={k}><span className="text-slate-500">{k}:</span> <b className="font-mono">{v}</b></div>)}
          </div>
          {results.length > 0 && (
            <div className="mt-4 space-y-1">
              {results.map((r, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  <span className={r.skipped ? "text-slate-400" : r.ok ? "text-emerald-600" : "text-red-600"}>{r.skipped ? "○" : r.ok ? "✓" : "✕"}</span>
                  <span className="font-medium">{r.label}</span>
                  {r.detail && <span className="truncate font-mono text-xs text-slate-500">{r.detail}</span>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
            <span className="text-sm font-semibold">Serial output</span>
            <div className="ml-auto flex items-center gap-2">
              {monitor ? (
                <>
                  <input className="input w-64 py-1 font-mono text-xs" placeholder="Send a line…" value={monitorInput} onChange={(e) => setMonitorInput(e.target.value)}
                    onKeyDown={async (e) => { if (e.key === "Enter") { await monitor.write(monitorInput); term(`> ${monitorInput}`); setMonitorInput(""); } }} />
                  <button className="btn-secondary btn-sm" onClick={async () => { await monitor.close(); setMonitor(null); term("--- monitor closed ---"); }}>Close monitor</button>
                </>
              ) : (
                <>
                  <select className="input w-28 py-1 text-xs" value={monitorBaud} onChange={(e) => setMonitorBaud(Number(e.target.value))}>
                    {[9600, 57600, 74880, 115200, 230400, 460800, 921600].map((b) => <option key={b}>{b}</option>)}
                  </select>
                  <button className="btn-secondary btn-sm" onClick={openMonitor} disabled={busy}>Open serial monitor</button>
                </>
              )}
              <button className="btn-ghost btn-sm" onClick={() => { logRef.current = ""; if (termRef.current) termRef.current.textContent = ""; }}>Clear</button>
            </div>
          </div>
          <pre ref={termRef} className="h-80 overflow-auto bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300" />
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center border-b border-slate-200 px-3 py-2">
            <span className="text-sm font-semibold">Recent devices</span>
            <Link href={`/projects/${project.id}/logs`} className="ml-auto text-xs text-brand-700 hover:underline">Full log →</Link>
          </div>
          <table className="table">
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono text-xs">{r.mac || "–"}</td>
                  <td className="text-xs">{r.firmwareLabel}</td>
                  <td><Badge tone={r.status === "success" ? "green" : r.status === "test_failed" ? "amber" : "red"}>{r.status.replace("_", " ")}</Badge></td>
                  <td className="text-right text-xs text-slate-400">{timeAgo(r.createdAt)}</td>
                </tr>
              ))}
              {!recent.length && <tr><td className="text-sm text-slate-400">Nothing flashed yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
