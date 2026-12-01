// Each screen of the one-page checker has its own address, so a refresh stays on the same screen
// and the browser's Back button (Android's too) moves between screens instead of leaving the app.
// Shared by the server page (which screen to render first) and the client (history updates).

export type Screen = "welcome" | "form" | "number" | "result";
export type StartScreen = Exclude<Screen, "result">;

const PARAM = "skrin";
const NAMES: Record<Screen, string | null> = { welcome: null, form: "semak", number: "nombor", result: "keputusan" };

export function screenUrl(screen: Screen): string {
  const name = NAMES[screen];
  return name ? `/?${PARAM}=${name}` : "/";
}

export function screenOf(value: unknown): Screen {
  if (value === NAMES.form) return "form";
  if (value === NAMES.number) return "number";
  if (value === NAMES.result) return "result";
  return "welcome";
}

// The screen to open on a fresh load. A result can't be rebuilt after a refresh, because the
// message is never kept ("Mesej dan gambar anda tidak disimpan"), so it opens the form instead.
export function startScreen(value: unknown): StartScreen {
  const screen = screenOf(value);
  return screen === "result" ? "form" : screen;
}

export function screenOfLocation(): Screen {
  return screenOf(new URLSearchParams(window.location.search).get(PARAM));
}
