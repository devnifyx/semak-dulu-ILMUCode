import "server-only";
import { env } from "./env";

// Tiny Upstash REST client (plain fetch, no SDK). Returns null when Upstash isn't configured or
// fails, so callers fall back to per-instance memory. Keys never contain raw IPs or URLs.
export async function redisPipeline(commands: (string | number)[][]): Promise<unknown[] | null> {
  let config: ReturnType<typeof env<"upstash">>;
  try {
    config = env("upstash");
  } catch {
    return null;
  }
  try {
    const res = await fetch(`${config.UPSTASH_REDIS_REST_URL.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: unknown; error?: string }[];
    return body.some((r) => r.error) ? null : body.map((r) => r.result);
  } catch {
    return null;
  }
}

// Short-lived cache (VirusTotal results). Memory fallback is per server instance.
const memoryCache = new Map<string, { value: string; expires: number }>();

export async function cacheGet(key: string): Promise<string | null> {
  const remote = await redisPipeline([["GET", key]]);
  if (remote) return typeof remote[0] === "string" ? remote[0] : null;
  const hit = memoryCache.get(key);
  return hit && hit.expires > Date.now() ? hit.value : null;
}

export async function cacheSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const remote = await redisPipeline([["SET", key, value, "EX", ttlSeconds]]);
  if (!remote) memoryCache.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
}
