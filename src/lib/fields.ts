import type { FieldDef } from "@/db/schema";

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  data: Record<string, unknown>;
}

function typeOk(type: FieldDef["type"], v: unknown) {
  switch (type) {
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "string": return typeof v === "string";
    case "boolean": return typeof v === "boolean";
    case "object": return typeof v === "object" && v !== null && !Array.isArray(v);
    case "array": return Array.isArray(v);
  }
}

/** Check a JSON message against a stream's field list. */
export function validateMessage(
  input: unknown,
  fields: FieldDef[],
  opts: { strict: boolean; ignoreKeys?: string[] },
): ValidationResult {
  const errors: string[] = [];
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: ["Message must be a JSON object"], data: {} };
  }
  const data = input as Record<string, unknown>;
  for (const f of fields) {
    const v = data[f.key];
    if (v === undefined || v === null) {
      if (f.required) errors.push(`"${f.key}" is required`);
      continue;
    }
    if (!typeOk(f.type, v)) {
      errors.push(`"${f.key}" must be ${f.type === "integer" ? "an integer" : `a ${f.type}`}`);
      continue;
    }
    if (typeof v === "number") {
      if (f.min !== undefined && f.min !== null && v < f.min) errors.push(`"${f.key}" must be at least ${f.min}`);
      if (f.max !== undefined && f.max !== null && v > f.max) errors.push(`"${f.key}" must be at most ${f.max}`);
    }
  }
  if (opts.strict) {
    const known = new Set([...fields.map((f) => f.key), ...(opts.ignoreKeys ?? [])]);
    for (const k of Object.keys(data)) if (!known.has(k)) errors.push(`"${k}" is not an allowed field`);
  }
  return { ok: errors.length === 0, errors, data };
}

export function exampleValue(f: FieldDef): unknown {
  switch (f.type) {
    case "number": return f.min !== undefined && f.max !== undefined ? Math.round(((f.min + f.max) / 2) * 10) / 10 : f.min !== undefined ? f.min + 1 : 23.5;
    case "integer": return f.min !== undefined && f.max !== undefined ? Math.round((f.min + f.max) / 2) : f.min !== undefined ? f.min + 1 : 42;
    case "string": return "text";
    case "boolean": return true;
    case "object": return {};
    case "array": return [];
  }
}

export function exampleMessage(fields: FieldDef[], deviceIdKey?: string) {
  const o: Record<string, unknown> = {};
  if (deviceIdKey) o[deviceIdKey] = "device-001";
  for (const f of fields) o[f.key] = exampleValue(f);
  return o;
}
