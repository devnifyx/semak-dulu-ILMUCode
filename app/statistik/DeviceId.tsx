"use client";

import { useSyncExternalStore } from "react";
import { DEVICE_ID_KEY } from "../_components/storageKeys";

// Shown at /statistik?peranti=1 so the developer can copy this device's ID into
// STATS_EXCLUDED_DEVICE_IDS (their own checks then don't count as real use).
function read(): string {
  try {
    return localStorage.getItem(DEVICE_ID_KEY) ?? "—";
  } catch {
    return "—";
  }
}

export function DeviceId({ label }: { label: string }) {
  const id = useSyncExternalStore(() => () => {}, read, () => "");
  return (
    <p>
      {label} <code>{id}</code>
    </p>
  );
}
