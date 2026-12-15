import { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import {
  CHECK_INTERVAL_MS,
  FIRST_CHECK_DELAY_MS,
  checkForUpdate,
  downloadUpdate,
  installAndRestart,
  shouldAnnounce,
  updatesEnabled,
  type UpdateStatus,
} from "./updater";

/**
 * Background update checks plus the banner state. Nothing here restarts the app or touches
 * terminals: installing only happens through `restart`, which the UI calls after a confirmation.
 */
export function useUpdates(autoUpdate: boolean, notify: (msg: string) => void) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const dismissed = useRef<string | null>(null);
  const busy = useRef(false);
  const statusRef = useRef(status);
  statusRef.current = status;

  const run = useCallback(
    async (manual: boolean) => {
      if (busy.current || statusRef.current) return; // already checking, or a banner is up
      busy.current = true;
      try {
        if (!(await updatesEnabled())) {
          if (manual) notify("Update checks are not available in this build.");
          return;
        }
        const current = await getVersion().catch(() => "");
        const r = await checkForUpdate(current);
        if (r.kind === "failed") {
          if (manual) notify("Could not check for updates right now. Try again later.");
        } else if (r.kind === "none") {
          if (manual) notify(`Kiln Terminal ${current} is up to date.`);
        } else if (manual || shouldAnnounce(current, r.version, dismissed.current)) {
          dismissed.current = null;
          setStatus({ kind: "available", version: r.version, notes: r.notes });
        }
      } finally {
        busy.current = false;
      }
    },
    [notify],
  );

  useEffect(() => {
    if (!autoUpdate) return;
    const first = setTimeout(() => void run(false), FIRST_CHECK_DELAY_MS);
    const every = setInterval(() => void run(false), CHECK_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [autoUpdate, run]);

  const download = useCallback(async () => {
    const s = statusRef.current;
    if (!s || s.kind === "downloading") return;
    const version = s.version;
    setStatus({ kind: "downloading", version, percent: null });
    const ok = await downloadUpdate((percent) => setStatus({ kind: "downloading", version, percent }));
    setStatus(ok ? { kind: "ready", version } : { kind: "error", version });
  }, []);

  const later = useCallback(() => {
    if (statusRef.current) dismissed.current = statusRef.current.version;
    setStatus(null);
  }, []);

  const restart = useCallback(async () => {
    const ok = await installAndRestart();
    if (!ok) {
      notify("The update could not be installed. Your terminals were not touched.");
      setStatus((s) => (s ? { kind: "error", version: s.version } : s));
    }
  }, [notify]);

  const check = useCallback(() => run(true), [run]);

  return { status, check, download, later, restart };
}
