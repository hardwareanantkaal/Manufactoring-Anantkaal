import { createHash } from "crypto";
import { db, schema } from "@/db";
import type { TestStep } from "@/db/schema";
import { admin, json, HttpError } from "@/lib/http";
import { getProject, listFirmwares, type Ctx } from "@/lib/repo";

type P = Ctx<{ id: string }>;
const CHIPS = ["esp32", "esp32s2", "esp32s3", "esp32c3", "esp32c6", "esp32h2", "esp8266", "stm32"];

export const GET = admin(async (_req, { params }: P) => {
  const { id } = await params;
  return json(await listFirmwares(id));
});

/** multipart form: name, version, chip, notes, flashBaud, monitorBaud, eraseAll, testSteps (JSON), file_0..n + offset_0..n */
export const POST = admin(async (req, { params }: P) => {
  const { id } = await params;
  await getProject(id);
  const form = await req.formData();
  const name = String(form.get("name") ?? "").trim();
  const version = String(form.get("version") ?? "").trim();
  const chip = String(form.get("chip") ?? "esp32");
  if (!name || !version) throw new HttpError(400, "Name and version are required");
  if (!CHIPS.includes(chip)) throw new HttpError(400, "Unknown chip");

  const files: { filename: string; offset: number; data: Buffer }[] = [];
  for (let i = 0; i < 8; i++) {
    const f = form.get(`file_${i}`);
    if (!(f instanceof File)) continue;
    const offStr = String(form.get(`offset_${i}`) ?? "0").trim();
    const offset = offStr.toLowerCase().startsWith("0x") ? parseInt(offStr, 16) : parseInt(offStr, 10);
    if (!Number.isFinite(offset) || offset < 0) throw new HttpError(400, `Invalid offset for ${f.name}`);
    if (f.size > 16 * 1024 * 1024) throw new HttpError(400, `${f.name} is larger than 16 MB`);
    files.push({ filename: f.name, offset, data: Buffer.from(await f.arrayBuffer()) });
  }
  if (!files.length) throw new HttpError(400, "Upload at least one .bin file");

  let testSteps: TestStep[] = [];
  try {
    testSteps = JSON.parse(String(form.get("testSteps") ?? "[]"));
  } catch {
    throw new HttpError(400, "Invalid test steps");
  }

  const fw = await db.transaction(async (tx) => {
    const [fw] = await tx
      .insert(schema.firmwares)
      .values({
        projectId: id, name, version, chip,
        notes: String(form.get("notes") ?? ""),
        flashBaud: Number(form.get("flashBaud") ?? 921600) || 921600,
        monitorBaud: Number(form.get("monitorBaud") ?? 115200) || 115200,
        eraseAll: form.get("eraseAll") === "true",
        testSteps,
      })
      .returning();
    for (const f of files) {
      await tx.insert(schema.firmwareFiles).values({
        firmwareId: fw.id, filename: f.filename, offset: f.offset, size: f.data.length,
        sha256: createHash("sha256").update(f.data).digest("hex"), data: f.data,
      });
    }
    return fw;
  });
  return json(fw, 201);
});
