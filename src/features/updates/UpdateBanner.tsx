import { useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { updatesApi, useUpdateInfo } from "./api";
import { errorMessage } from "@/shared/api/ipc";
import { Button, ProgressBar } from "@/shared/ui/primitives";
import { toast } from "@/shared/ui/toast";

/** Shown at the top of the main window while an update downloads or is ready. */
export function UpdateBanner() {
  const info = useUpdateInfo();
  const [hidden, setHidden] = useState(false);
  const [installing, setInstalling] = useState(false);
  if (!info || hidden) return null;

  if (info.status === "downloading") {
    return (
      <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 animate-fade-up">
        <Download size={14} className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px]">Downloading TickBit {info.latestVersion}…</p>
          <ProgressBar value={info.progress} className="mt-1.5" />
        </div>
        <span className="text-[11.5px] tabular-nums text-faint">{Math.round(info.progress * 100)}%</span>
      </div>
    );
  }

  if (info.status === "ready") {
    return (
      <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 animate-fade-up">
        <RefreshCw size={14} className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="font-pixel text-[14px] leading-tight">TickBit {info.latestVersion} is ready</p>
          <p className="text-[11.5px] text-muted">{installing ? "Installing… TickBit will reopen in a moment." : "Restart takes a few seconds. Your data stays."}</p>
        </div>
        {!installing && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>
              Later
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setInstalling(true);
                updatesApi.install().catch((e) => {
                  setInstalling(false);
                  toast.error(errorMessage(e));
                });
              }}
            >
              Restart to update
            </Button>
          </>
        )}
      </div>
    );
  }

  return null;
}
