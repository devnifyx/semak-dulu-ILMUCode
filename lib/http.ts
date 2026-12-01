// Shared helpers for the public API routes (SECURITY.md §2.2).

// Vercel sets x-forwarded-for; the first entry is the client. Used only as a hashed rate-limit key.
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

// Browsers send Origin on cross-site POSTs; reject other sites' pages.
export function foreignOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

// docs/API.md error format.
export function apiError(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ error: { code, message } }, { status, headers });
}
