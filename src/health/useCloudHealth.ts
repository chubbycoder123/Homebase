// Asks the cloud worker how it's doing (its /status) when the app opens and every 5 minutes while
// it's on screen, for ☰ More → 🩺 Health and the warning shown when the cloud has stopped.

import { useCallback, useEffect, useState } from "react";
import { isGuest } from "../guest";
import type { CloudSettings, CloudStatus } from "../reminders/cloud";
import { cloudRequest } from "../reminders/cloud";
import type { CloudHealth } from "./status";

export const CLOUD_ASK_EVERY_MS = 5 * 60_000;

export function useCloudHealth(cloud: CloudSettings): { health: CloudHealth; refresh: () => Promise<void> } {
  // A guest never uses the owner's cloud.
  const connected = cloud.connected && !isGuest();
  const [answer, setAnswer] = useState<{ status: CloudStatus | null; error: string }>({ status: null, error: "" });

  const refresh = useCallback(async () => {
    if (!connected) return;
    try {
      const status = await cloudRequest<CloudStatus>(cloud, "/status");
      setAnswer({ status, error: "" });
    } catch (error) {
      setAnswer((previous) => ({ ...previous, error: error instanceof Error ? error.message : "Couldn't reach the cloud." }));
    }
  }, [cloud, connected]);

  useEffect(() => {
    if (!connected) return;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, CLOUD_ASK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [connected, refresh]);

  return { health: { connected, ...answer }, refresh };
}
