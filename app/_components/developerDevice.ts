// "Developer device": the developer opens /?pembangun=1 once on each of their own phones and
// laptops, and checks from that device are then not logged, so /statistik counts only real use.
// /?pembangun=0 turns it off. Kept in this browser only (localStorage), like the language choice.
const KEY = "semakdulu.developer";
const EVENT = "semakdulu-developer";
// What ?pembangun just did on this page load (for a one-line confirmation); null if nothing.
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

// Reads ?pembangun=1 / ?pembangun=0, saves the choice and removes it from the address bar.
// Returns the new setting, or null when the address has no such parameter.
export function applyDeveloperParam(): boolean | null {
  const url = new URL(window.location.href);
  const value = url.searchParams.get("pembangun");
  if (value !== "1" && value !== "0") return null;
  try {
    if (value === "1") localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing: the mark can't be kept.
    return null;
  }
  url.searchParams.delete("pembangun");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  lastChange = value === "1";
  window.dispatchEvent(new Event(EVENT));
  return lastChange;
}
