"use client";

import { useEffect, useState } from "react";
import { api, fmtTime, timeAgo } from "@/lib/client";
import { useProject } from "@/components/ProjectContext";
import { CodeBlock, ErrorText, Field, PageHeader } from "@/components/ui";

interface Key { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string }

export default function SettingsPage() {
  const { project, reload } = useProject();
  const [form, setForm] = useState({ name: project.name, slug: project.slug, description: project.description, color: project.color });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [keys, setKeys] = useState<Key[]>([]);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [keyName, setKeyName] = useState("");
  const [pub, setPub] = useState({ topic: "", payload: '{"cmd":"ping"}', retain: false });
  const [pubMsg, setPubMsg] = useState("");

  const loadKeys = () => api<Key[]>(`/api/admin/projects/${project.id}/keys`).then(setKeys);
  useEffect(() => {
    loadKeys();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(`/api/admin/projects/${project.id}`, { method: "PATCH", json: form });
      await reload();
      setMsg("Saved");
      setTimeout(() => setMsg(""), 2000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function createKey() {
    const k = await api<{ key: string }>(`/api/admin/projects/${project.id}/keys`, { method: "POST", json: { name: keyName } });
    setNewKey(k.key);
    setKeyName("");
    loadKeys();
  }

  async function publish() {
    setPubMsg("");
    try {
      let payload: unknown = pub.payload;
      try { payload = JSON.parse(pub.payload); } catch {}
      await api("/api/admin/mqtt/publish", { method: "POST", json: { topic: pub.topic, payload, retain: pub.retain } });
      setPubMsg("Sent ✓");
    } catch (e) {
      setPubMsg((e as Error).message);
    }
  }

  async function removeProject() {
    const typed = prompt(`This deletes the project, its firmware, logs and all stored data. Type "${project.slug}" to confirm.`);
    if (typed !== project.slug) return;
    await api(`/api/admin/projects/${project.id}`, { method: "DELETE" });
    window.location.href = "/";
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <form onSubmit={save} className="card space-y-3 p-5">
          <PageHeader title="Project" />
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="URL name" hint="Changing this changes every API URL of this project."><input className="input font-mono" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></Field>
          <Field label="Description"><textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Colour"><input type="color" className="h-9 w-16 rounded" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></Field>
          <ErrorText error={error} />
          <div className="flex items-center gap-3"><button className="btn-primary">Save</button><span className="text-sm text-emerald-600">{msg}</span></div>
        </form>

        <div className="card space-y-3 p-5">
          <PageHeader title="Send an MQTT message" sub="Send a command to a device through your broker." />
          <Field label="Topic"><input className="input font-mono" placeholder={`anantkaal/${project.slug}/DEVICE_ID/cmd`} value={pub.topic} onChange={(e) => setPub({ ...pub, topic: e.target.value })} /></Field>
          <Field label="Payload (JSON or text)"><textarea className="input font-mono text-xs" rows={3} value={pub.payload} onChange={(e) => setPub({ ...pub, payload: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pub.retain} onChange={(e) => setPub({ ...pub, retain: e.target.checked })} /> Retain</label>
          <div className="flex items-center gap-3"><button className="btn-secondary" onClick={publish}>Publish</button><span className="text-sm">{pubMsg}</span></div>
        </div>

        <div className="card space-y-3 border-red-200 p-5">
          <div className="font-semibold text-red-700">Delete project</div>
          <button className="btn-danger" onClick={removeProject}>Delete this project</button>
        </div>
      </div>

      <div className="card space-y-4 p-5">
        <PageHeader title="API keys" sub="Devices send one of these keys in the x-api-key header when an endpoint requires a key." />
        <div className="flex gap-2">
          <input className="input" placeholder="Key name, e.g. Production devices" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
          <button className="btn-primary whitespace-nowrap" onClick={createKey}>Create key</button>
        </div>
        {newKey && (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <div className="text-sm font-medium text-amber-900">Copy this key now. It will not be shown again.</div>
            <CodeBlock code={newKey} lang="API key" />
          </div>
        )}
        <table className="table">
          <thead><tr><th>Name</th><th>Key</th><th>Last used</th><th /></tr></thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id}>
                <td>{k.name}<div className="text-xs text-slate-400">Created {fmtTime(k.createdAt)}</div></td>
                <td className="font-mono text-xs">{k.prefix}_••••</td>
                <td className="text-xs">{timeAgo(k.lastUsedAt)}</td>
                <td className="text-right">
                  <button className="btn-ghost btn-sm text-red-600" onClick={async () => { if (confirm(`Delete key "${k.name}"? Devices using it stop working.`)) { await api(`/api/admin/keys/${k.id}`, { method: "DELETE" }); loadKeys(); } }}>Delete</button>
                </td>
              </tr>
            ))}
            {!keys.length && <tr><td colSpan={4} className="text-sm text-slate-400">No keys yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
