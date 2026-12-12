"use client";

import { useEffect, useState } from "react";
import type { TestStep } from "@/db/schema";
import { api, fmtBytes, fmtTime, hex } from "@/lib/client";
import { CHIPS, chipLabel, guessOffset } from "@/lib/chips";
import type { FirmwareRow } from "@/lib/types";
import { useProject } from "@/components/ProjectContext";
import { Badge, Empty, ErrorText, Field, Modal, PageHeader } from "@/components/ui";
import { TestStepsEditor } from "@/components/TestStepsEditor";

interface PendingFile { file: File; offset: string }

export default function FirmwarePage() {
  const { project } = useProject();
  const [list, setList] = useState<FirmwareRow[] | null>(null);
  const [upload, setUpload] = useState(false);
  const [edit, setEdit] = useState<FirmwareRow | null>(null);

  const load = () => api<FirmwareRow[]>(`/api/admin/projects/${project.id}/firmwares`).then(setList);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  async function remove(f: FirmwareRow) {
    if (!confirm(`Delete ${f.name} ${f.version}? Flash logs are kept.`)) return;
    await api(`/api/admin/firmwares/${f.id}`, { method: "DELETE" });
    load();
  }
  async function makeDefault(f: FirmwareRow) {
    await api(`/api/admin/firmwares/${f.id}`, { method: "PATCH", json: { isDefault: true } });
    load();
  }

  return (
    <>
      <PageHeader
        title="Firmware library"
        sub="Upload .bin files once, with a version, and operators pick them in the Flash Station. One project can hold many firmwares."
        actions={<button className="btn-primary" onClick={() => setUpload(true)}>+ Upload firmware</button>}
      />
      {list === null ? (
        <div className="text-sm text-slate-500">Loading…</div>
      ) : list.length === 0 ? (
        <Empty title="No firmware yet" text="Upload a merged .bin (like Merged.ino.bin at 0x0) or separate bootloader / partitions / app files." action={<button className="btn-primary" onClick={() => setUpload(true)}>Upload firmware</button>} />
      ) : (
        <div className="card overflow-hidden">
          <table className="table">
            <thead>
              <tr><th>Firmware</th><th>Chip</th><th>Files</th><th>Serial tests</th><th>Uploaded</th><th /></tr>
            </thead>
            <tbody>
              {list.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div className="flex items-center gap-2 font-medium">
                      {f.name} <Badge tone="blue">v{f.version}</Badge> {f.isDefault && <Badge tone="green">Default</Badge>}
                    </div>
                    {f.notes && <div className="mt-0.5 max-w-md text-xs text-slate-500">{f.notes}</div>}
                  </td>
                  <td>{chipLabel(f.chip)}</td>
                  <td className="font-mono text-xs">
                    {f.files.map((x) => (
                      <div key={x.id}>
                        <a className="text-brand-700 hover:underline" href={`/api/admin/firmwares/${f.id}/files/${x.id}`}>{x.filename}</a>{" "}
                        <span className="text-slate-400">@ {hex(x.offset)} · {fmtBytes(x.size)}</span>
                      </div>
                    ))}
                  </td>
                  <td className="text-xs text-slate-600">{f.testSteps.length ? `${f.testSteps.length} steps` : "None"}</td>
                  <td className="text-xs text-slate-500">{fmtTime(f.createdAt)}</td>
                  <td className="whitespace-nowrap text-right">
                    {!f.isDefault && <button className="btn-ghost btn-sm" onClick={() => makeDefault(f)}>Make default</button>}
                    <button className="btn-ghost btn-sm" onClick={() => setEdit(f)}>Edit</button>
                    <button className="btn-ghost btn-sm text-red-600" onClick={() => remove(f)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {upload && <UploadModal projectId={project.id} onClose={() => setUpload(false)} onDone={() => { setUpload(false); load(); }} />}
      {edit && <EditModal fw={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </>
  );
}

function UploadModal({ projectId, onClose, onDone }: { projectId: string; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: "", version: "1.0.0", chip: "esp32", notes: "", flashBaud: 921600, monitorBaud: 115200, eraseAll: false });
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [steps, setSteps] = useState<TestStep[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const add = Array.from(list).map((file) => ({ file, offset: hex(guessOffset(file.name, form.chip)) }));
    setFiles((f) => [...f, ...add].slice(0, 8));
    if (!form.name && list[0]) setForm((x) => ({ ...x, name: list[0].name.replace(/\.(ino\.)?(merged\.)?bin$/i, "").replace(/\.ino$/i, "") }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!files.length) return setError("Add at least one .bin file");
    setBusy(true);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
    fd.append("testSteps", JSON.stringify(steps));
    files.forEach((f, i) => {
      fd.append(`file_${i}`, f.file);
      fd.append(`offset_${i}`, f.offset);
    });
    try {
      await api(`/api/admin/projects/${projectId}/firmwares`, { method: "POST", body: fd });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Upload firmware" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Main firmware" /></Field>
          <Field label="Version"><input className="input" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} required /></Field>
          <Field label="Chip">
            <select className="input" value={form.chip} onChange={(e) => setForm({ ...form, chip: e.target.value })}>
              {CHIPS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Flash speed (baud)">
            <select className="input" value={form.flashBaud} onChange={(e) => setForm({ ...form, flashBaud: Number(e.target.value) })}>
              {[115200, 230400, 460800, 921600].map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Notes"><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="What changed in this version" /></Field>

        <div>
          <span className="label">.bin files</span>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm text-slate-500 hover:border-brand-500"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
            <input type="file" accept=".bin" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
            Drop .bin files here or click to choose. A merged file (Merged.ino.bin) goes at 0x0.
          </label>
          {files.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {files.map((f, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span className="flex-1 truncate font-mono text-xs">{f.file.name} <span className="text-slate-400">({fmtBytes(f.file.size)})</span></span>
                  <span className="text-xs text-slate-500">offset</span>
                  <input className="input w-28 font-mono text-xs" value={f.offset} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, offset: e.target.value } : x)))} />
                  <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Serial monitor speed after flashing (baud)">
            <input className="input" type="number" value={form.monitorBaud} onChange={(e) => setForm({ ...form, monitorBaud: Number(e.target.value) })} />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={form.eraseAll} onChange={(e) => setForm({ ...form, eraseAll: e.target.checked })} /> Erase the whole flash before writing
          </label>
        </div>

        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-medium">Serial tests after flashing ({steps.length})</summary>
          <div className="mt-3"><TestStepsEditor steps={steps} onChange={setSteps} /></div>
        </details>

        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? "Uploading…" : "Upload"}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditModal({ fw, onClose, onDone }: { fw: FirmwareRow; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: fw.name, version: fw.version, notes: fw.notes, flashBaud: fw.flashBaud, monitorBaud: fw.monitorBaud, eraseAll: fw.eraseAll });
  const [steps, setSteps] = useState<TestStep[]>(fw.testSteps);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/api/admin/firmwares/${fw.id}`, { method: "PATCH", json: { ...form, testSteps: steps } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Edit ${fw.name}`} wide>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Version"><input className="input" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} /></Field>
          <Field label="Flash speed">
            <select className="input" value={form.flashBaud} onChange={(e) => setForm({ ...form, flashBaud: Number(e.target.value) })}>
              {[115200, 230400, 460800, 921600].map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Monitor speed"><input className="input" type="number" value={form.monitorBaud} onChange={(e) => setForm({ ...form, monitorBaud: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Notes"><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.eraseAll} onChange={(e) => setForm({ ...form, eraseAll: e.target.checked })} /> Erase the whole flash before writing
        </label>
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 text-sm font-medium">Serial tests after flashing</div>
          <TestStepsEditor steps={steps} onChange={setSteps} />
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
