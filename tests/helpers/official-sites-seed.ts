import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Brand } from "@/lib/links/local";

// The brand rows seeded by migration 0002, so offline tests and the eval use the same list the
// database starts with instead of a second copy.
const ROW = /^\s*\('((?:[^']|'')+)',\s*'\{([^}]*)\}',\s*'\{([^}]*)\}'\)[,;]\s*$/;

export function seedBrands(): Brand[] {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/0002_official_sites.sql"), "utf8");
  return sql.split("\n").flatMap((line) => {
    const m = ROW.exec(line);
    return m ? [{ name: m[1].replace(/''/g, "'"), keywords: m[2].split(","), domains: m[3].split(",") }] : [];
  });
}
