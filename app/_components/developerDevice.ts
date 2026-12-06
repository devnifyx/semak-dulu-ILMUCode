const KEY = "semakdulu.developer";
const EVENT = "semakdulu-developer";
let lastChange: boolean | null = null;

export function developerChange(): boolean | null {
  return lastChange;
}

export function isDeveloperDevice(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function subscribeDeveloperDevice(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

export function applyDeveloperParam(): boolean | null {
  const url = new URL(window.location.href);
  const value = url.searchParams.get("pembangun");
  if (value !== "1" && value !== "0") return null;
  try {
    if (value === "1") localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    return null;
  }
  url.searchParams.delete("pembangun");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  lastChange = value === "1";
  window.dispatchEvent(new Event(EVENT));
  return lastChange;
}
