import { NextResponse } from "next/server";
import { HttpError } from "@/lib/http";
import { readLatest } from "@/lib/history";
import { CORS, resolveEndpoint } from "@/lib/public-api";
import type { Ctx } from "@/lib/repo";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Latest value per device: GET /api/v1/<project>/<endpoint>/latest?device= */
export async function GET(req: Request, { params }: Ctx<{ project: string; endpoint: string }>) {
  try {
    const { project, endpoint } = await params;
    const { stream } = await resolveEndpoint(req, project, endpoint);
    if (!stream.allowRead) throw new HttpError(403, "Reading is turned off for this endpoint");
    const device = new URL(req.url).searchParams.get("device");
    let rows = await readLatest(stream.id);
    if (device) rows = rows.filter((r) => r.deviceId === device);
    return NextResponse.json({ ok: true, data: device ? rows[0] ?? null : rows }, { headers: CORS });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return NextResponse.json({ ok: false, error: e instanceof HttpError ? e.message : "Server error" }, { status, headers: CORS });
  }
}
