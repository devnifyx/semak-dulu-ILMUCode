import { z } from "zod";
import { saveFeedback } from "@/lib/db";
import { apiError, clientIp, foreignOrigin } from "@/lib/http";
import { checkRateLimit } from "@/lib/ratelimit";

// POST /api/feedback (docs/API.md): 👍/👎 and "was it really a scam?" for one check.

const Body = z
  .strictObject({
    checkId: z.uuid(),
    helpful: z.boolean().optional(),
    actuallyScam: z.boolean().optional(),
  })
  .refine((b) => b.helpful !== undefined || b.actuallyScam !== undefined, "nothing to record");

export async function POST(request: Request) {
  if (foreignOrigin(request)) return apiError(403, "forbidden_origin", "Request not allowed.");
  const retryAfter = await checkRateLimit(clientIp(request), "feedback");
  if (retryAfter !== null) {
    return apiError(429, "rate_limited", "Too many requests. Please wait a minute.", { "Retry-After": String(retryAfter) });
  }

  const raw = await request.text();
  if (raw.length > 1_000) return apiError(413, "payload_too_large", "Request too large.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return apiError(400, "invalid_input", "Invalid request.");
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return apiError(400, "invalid_input", "Invalid request.");

  const { checkId, helpful, actuallyScam } = parsed.data;
  const result = await saveFeedback({
    check_id: checkId,
    ...(helpful !== undefined ? { helpful } : {}),
    ...(actuallyScam !== undefined ? { actually_scam: actuallyScam } : {}),
  });
  if (result === "not_found") return apiError(404, "not_found", "Unknown check.");
  if (result === "error") return apiError(500, "internal_error", "Something went wrong. Please try again.");
  return new Response(null, { status: 204 }); // saved, or skipped because Supabase isn't set up yet
}
