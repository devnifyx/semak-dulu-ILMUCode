import "server-only";
import { z } from "zod";

// Each service's settings are validated the first time that service is used, so the app
// still builds and runs before every account exists, and a missing key fails loudly then.
// Error messages name the variables only; values are never printed (SECURITY.md §4).
const schemas = {
  ilmu: z.object({
    ILMU_API_KEY: z.string().startsWith("sk-"),
    ILMU_BASE_URL: z.url().default("https://api.ilmu.ai/v1"),
  }),
  safeBrowsing: z.object({
    GOOGLE_SAFE_BROWSING_KEY: z.string().min(1),
  }),
  virusTotal: z.object({
    VIRUSTOTAL_API_KEY: z.string().min(1),
  }),
  urlhaus: z.object({
    URLHAUS_AUTH_KEY: z.string().min(1),
  }),
  supabase: z.object({
    SUPABASE_URL: z.url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  }),
  upstash: z.object({
    UPSTASH_REDIS_REST_URL: z.url(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  }),
  firecrawl: z.object({
    FIRECRAWL_API_KEY: z.string().startsWith("fc-"),
  }),
  deviceHash: z.object({
    DEVICE_HASH_SALT: z.string().min(32),
  }),
  stats: z.object({
    // Comma-separated raw device IDs (from /statistik?peranti=1) whose checks don't count.
    STATS_EXCLUDED_DEVICE_IDS: z.string().default(""),
  }),
};

type Service = keyof typeof schemas;

export function env<S extends Service>(service: S): z.infer<(typeof schemas)[S]> {
  const parsed = schemas[service].safeParse(process.env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Missing or invalid environment variables for ${service}: ${names.join(", ")}`);
  }
  return parsed.data as z.infer<(typeof schemas)[S]>;
}
