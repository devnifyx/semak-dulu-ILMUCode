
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

export function startScreen(value: unknown): StartScreen {
  const screen = screenOf(value);
  return screen === "result" ? "form" : screen;
}

export function screenOfLocation(): Screen {
  return screenOf(new URLSearchParams(window.location.search).get(PARAM));
}
