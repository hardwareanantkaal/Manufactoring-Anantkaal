// Loaded first so DATABASE_URL etc. exist before the database module is imported.
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
