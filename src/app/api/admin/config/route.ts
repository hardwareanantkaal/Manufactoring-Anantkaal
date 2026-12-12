import { admin, json } from "@/lib/http";
import { publicConfig } from "@/lib/config";

export const GET = admin(async () => json(publicConfig()));
