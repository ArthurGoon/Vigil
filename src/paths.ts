import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

/** SQLite file. Defaults to data/vigil.db inside the project; ":memory:" is used by tests. */
export function databasePath(): string {
  return process.env.VIGIL_DB || join(ROOT_DIR, "data", "vigil.db");
}
