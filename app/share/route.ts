// Fallback for the Android Share Target when the service worker isn't active yet (e.g. the very
// first share right after installing). The shared body is deliberately NOT read or logged
// (docs/SECURITY.md §3.4); the user just lands on the check form (not the welcome screen) and can paste instead.
export async function POST() {
  return new Response(null, { status: 303, headers: { Location: "/?skrin=semak" } });
}

export async function GET() {
  return new Response(null, { status: 303, headers: { Location: "/?skrin=semak" } });
}
