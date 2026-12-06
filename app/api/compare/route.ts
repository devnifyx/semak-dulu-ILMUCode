import { z } from "zod";
import { apiError, clientIp, foreignOrigin } from "@/lib/http";
import { compareLink, realCompareDeps } from "@/lib/links/compare";
import { checkRateLimit, consumeIlmuBudget, consumeScreenshotBudget } from "@/lib/ratelimit";
import { verifyCompare } from "@/lib/signedToken";

export const maxDuration = 60;

const MAX_BODY_BYTES = 5_000;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const Body = z.strictObject({
  url: z.url({ protocol: /^https?$/ }).max(2_048),
  site: z.union([z.literal(""), z.string().max(253).regex(DOMAIN)]),
  token: z.string().max(100),
});

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return apiError(413, "payload_too_large", "Request too large.");
  if (foreignOrigin(request)) return apiError(403, "forbidden_origin", "Request not allowed.");

  const ip = clientIp(request);
  const retryAfter = await checkRateLimit(ip, "compare");
  if (retryAfter !== null) {
    return apiError(429, "rate_limited", "Too many requests.", { "Retry-After": String(retryAfter) });
  }

  let parsed;
  try {
    parsed = Body.safeParse(JSON.parse(raw));
  } catch {
    return apiError(400, "invalid_input", "Invalid request.");
  }
  if (!parsed.success) return apiError(400, "invalid_input", "Invalid request.");
  const { url, site, token } = parsed.data;
  if (!verifyCompare(url, site, token)) return apiError(403, "invalid_token", "Request not allowed.");

  if (!(await consumeScreenshotBudget())) return apiError(503, "compare_unavailable", "Comparison not available.");

  const visionAllowed = async () => (await checkRateLimit(ip, "vision")) === null && (await consumeIlmuBudget("vision"));
  try {
    const result = await compareLink(url, site, realCompareDeps(visionAllowed, consumeScreenshotBudget));
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(`[compare] failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return apiError(500, "internal_error", "Something went wrong.");
  }
}
