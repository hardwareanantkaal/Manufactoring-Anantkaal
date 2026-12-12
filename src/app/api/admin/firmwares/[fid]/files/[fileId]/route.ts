import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { admin, json } from "@/lib/http";
import type { Ctx } from "@/lib/repo";

export const GET = admin(async (_req, { params }: Ctx<{ fid: string; fileId: string }>) => {
  const { fid, fileId } = await params;
  const [f] = await db
    .select()
    .from(schema.firmwareFiles)
    .where(and(eq(schema.firmwareFiles.id, fileId), eq(schema.firmwareFiles.firmwareId, fid)))
    .limit(1);
  if (!f) return json({ error: "File not found" }, 404);
  return new Response(new Uint8Array(f.data), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${f.filename.replace(/"/g, "")}"`,
      "x-sha256": f.sha256,
    },
  });
});
