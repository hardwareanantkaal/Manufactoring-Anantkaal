"use client";
/// <reference types="w3c-web-serial" />

/** A simple line-based serial session used for tests and the serial monitor. */
export class SerialSession {
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private buffer = "";
  private lines: string[] = [];
  private listeners = new Set<(line: string) => void>();
  private closed = false;
  private loop: Promise<void> | null = null;

  constructor(public port: SerialPort, private onRaw?: (text: string) => void) {}

  async open(baudRate: number, resetDevice = true) {
    await this.port.open({ baudRate, bufferSize: 64 * 1024 });
    // Release EN and IO0 so the chip runs its program.
    await this.port.setSignals({ dataTerminalReady: false, requestToSend: false });
    if (resetDevice) {
      await this.port.setSignals({ requestToSend: true });
      await sleep(120);
      await this.port.setSignals({ requestToSend: false });
    }
    this.loop = this.readLoop();
  }

  private async readLoop() {
    const decoder = new TextDecoder();
    while (!this.closed && this.port.readable) {
      this.reader = this.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (!value) continue;
          const text = decoder.decode(value, { stream: true });
          this.onRaw?.(text);
          this.buffer += text;
          let idx;
          while ((idx = this.buffer.search(/\r?\n/)) >= 0) {
            const line = this.buffer.slice(0, idx).replace(/\r$/, "");
            this.buffer = this.buffer.slice(this.buffer[idx] === "\r" ? idx + 2 : idx + 1);
            this.lines.push(line);
            if (this.lines.length > 2000) this.lines.shift();
            this.listeners.forEach((l) => l(line));
          }
        }
      } catch {
        // port lost or reader cancelled
      } finally {
        this.reader.releaseLock();
        this.reader = null;
      }
      if (this.closed) break;
    }
  }

  async write(text: string, eol = "\n") {
    if (!this.port.writable) throw new Error("Port is not writable");
    const w = this.port.writable.getWriter();
    try {
      await w.write(new TextEncoder().encode(text + eol));
    } finally {
      w.releaseLock();
    }
  }

  /** Wait for a line (or the unfinished buffer) that matches. Lines received since `since` are checked too. */
  waitFor(re: RegExp, timeoutMs: number, since = 0): Promise<RegExpExecArray> {
    for (const l of this.lines.slice(since)) {
      const m = re.exec(l);
      if (m) return Promise.resolve(m);
    }
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.listeners.delete(fn);
        reject(new Error(`Timed out after ${timeoutMs} ms waiting for /${re.source}/`));
      }, timeoutMs);
      const fn = (line: string) => {
        const m = re.exec(line);
        if (m) {
          clearTimeout(t);
          this.listeners.delete(fn);
          resolve(m);
        }
      };
      this.listeners.add(fn);
    });
  }

  get lineCount() {
    return this.lines.length;
  }

  async close() {
    this.closed = true;
    try {
      await this.reader?.cancel();
    } catch {}
    await this.loop?.catch(() => {});
    try {
      await this.port.close();
    } catch {}
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function webSerialSupported() {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

export function portLabel(port: SerialPort) {
  const i = port.getInfo();
  if (!i.usbVendorId) return "Serial port";
  const vid = i.usbVendorId.toString(16).padStart(4, "0");
  const pid = (i.usbProductId ?? 0).toString(16).padStart(4, "0");
  const known: Record<string, string> = { "10c4": "CP210x", "1a86": "CH340/CH9102", "0403": "FTDI", "303a": "Espressif USB" };
  return `${known[vid] ?? "USB serial"} (${vid}:${pid})`;
}

/** Find {{name}} variables used in send steps (mac is filled automatically). */
export function stepVariables(texts: (string | undefined)[]) {
  const out = new Set<string>();
  for (const t of texts) for (const m of (t ?? "").matchAll(/\{\{\s*(\w+)\s*\}\}/g)) if (m[1] !== "mac") out.add(m[1]);
  return [...out];
}

export function fillVariables(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? "");
}
