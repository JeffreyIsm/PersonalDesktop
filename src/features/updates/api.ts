import { useEffect, useState } from "react";
import { call } from "@/shared/api/ipc";
import { EVENTS, useTauriEvent } from "@/shared/api/events";

export type UpdateStatus = "idle" | "checking" | "upToDate" | "downloading" | "ready" | "error";

export interface UpdateInfo {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string | null;
  notes: string | null;
  progress: number;
  lastChecked: string | null;
  error: string | null;
}

export const updatesApi = {
  status: () => call<UpdateInfo>("update_status"),
  check: () => call<UpdateInfo>("update_check"),
  /** Installs the downloaded update; TickBit closes and reopens on the new version. */
  install: () => call<void>("update_install"),
};

/** Live update status, kept in sync with the backend's broadcasts. */
export function useUpdateInfo(): UpdateInfo | null {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    updatesApi.status().then(setInfo).catch(() => {});
  }, []);
  useTauriEvent<UpdateInfo>(EVENTS.updateStatus, setInfo);
  return info;
}
