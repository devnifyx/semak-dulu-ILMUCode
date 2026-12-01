"use client";

import { useSyncExternalStore } from "react";
import { isDeveloperDevice, subscribeDeveloperDevice } from "../_components/developerDevice";
import { DEVICE_ID_KEY } from "../_components/storageKeys";

// Shown at /statistik?peranti=1: this device's ID (for STATS_EXCLUDED_DEVICE_IDS), and whether it is
// marked as a developer device with /?pembangun=1 (then its checks aren't logged at all).
function read(): string {
  try {
    return localStorage.getItem(DEVICE_ID_KEY) ?? "—";
  } catch {
    return "—";
  }
}

export function DeviceId({ label, developerLabel }: { label: string; developerLabel: string }) {
  const id = useSyncExternalStore(() => () => {}, read, () => "");
  const developer = useSyncExternalStore(subscribeDeveloperDevice, isDeveloperDevice, () => false);
  return (
    <>
      <p>
        {label} <code>{id}</code>
      </p>
      {developer && <p>{developerLabel}</p>}
    </>
  );
}
