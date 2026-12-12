import { NextResponse } from "next/server";
import { HttpError } from "@/lib/http";
import { ingest } from "@/lib/ingest";
import { readHistory } from "@/lib/history";
import { CORS, resolveEndpoint } from "@/lib/public-api";
import type { Ctx } from "@/lib/repo";

type P = Ctx<{ project: string; endpoint: string }>;

function out(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: CORS });
}

function fail(e: unknown) {
  if (e instanceof HttpError) return out({ ok: false, error: e.message }, e.status);
  console.error(e);
  return out({ ok: false, error: "Server error" }, 500);
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Device sends data: POST /api/v1/<project>/<endpoint>  (one object, or an array of objects) */
export async function POST(req: Request, { params }: P) {
  try {
    const { project, endpoint } = await params;
    const { stream } = await resolveEndpoint(req, project, endpoint);
    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      throw new HttpError(400, "Body must be valid JSON");
    }
    const deviceHeader = req.headers.get("x-device-id") ?? new URL(req.url).searchParams.get("device") ?? undefined;
    const items = Array.isArray(payload) ? payload.slice(0, 500) : [payload];
    const results = [];
    for (const item of items) results.push(await ingest(stream, item, deviceHeader));
    const bad = results.filter((r) => !r.ok);
    if (!Array.isArray(payload)) {
      return bad.length ? out({ ok: false, errors: bad[0].errors }, 422) : out({ ok: true, stored: results[0].stored });
    }
    return out({ ok: bad.length === 0, accepted: results.length - bad.length, rejected: bad.length, errors: bad.map((b) => b.errors) }, bad.length ? 207 : 200);
  } catch (e) {
    return fail(e);
  }
}

/** Read history: GET /api/v1/<project>/<endpoint>?device=&from=&to=&limit= */
export async function GET(req: Request, { params }: P) {
  try {
    const { project, endpoint } = await params;
    const { stream } = await resolveEndpoint(req, project, endpoint);
    if (!stream.allowRead) throw new HttpError(403, "Reading is turned off for this endpoint");
    const u = new URL(req.url).searchParams;
    const rows = await readHistory(stream.id, {
      device: u.get("device"), from: u.get("from"), to: u.get("to"),
      limit: Number(u.get("limit") ?? 100), order: u.get("order") === "asc" ? "asc" : "desc",
    });
    return out({ ok: true, count: rows.length, data: rows });
  } catch (e) {
    return fail(e);
  }
}
