import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { useState } from "react";

import {
  formatPercent,
  toMessage,
  updateErrorText,
} from "@/components/settings/utils";

type UpdateState =
  | { step: "idle" | "checking" | "current" }
  | { step: "available"; update: Update; error?: string }
  | { step: "downloading"; update: Update; downloaded: number; total: number | null }
  | { step: "installed"; error?: string }
  | { step: "failed"; error: string };

/** Looks for a new version, installs it and starts it. */
export function useAppUpdate(appVersion: string | null) {
  const [state, setState] = useState<UpdateState>({ step: "idle" });

  const checkForUpdate = async () => {
    setState({ step: "checking" });
    try {
      const update = await check();
      setState(update ? { step: "available", update } : { step: "current" });
    } catch (error) {
      setState({ step: "failed", error: updateErrorText(toMessage(error), appVersion) });
    }
  };

  const install = async () => {
    if (state.step !== "available") return;
    const { update } = state;

    setState({ step: "downloading", update, downloaded: 0, total: null });
    try {
      await update.downloadAndInstall((event: DownloadEvent) => {
        setState((current) => {
          if (current.step !== "downloading") return current;
          if (event.event === "Started") {
            return { ...current, downloaded: 0, total: event.data.contentLength ?? null };
          }
          if (event.event === "Progress") {
            return { ...current, downloaded: current.downloaded + event.data.chunkLength };
          }
          return current;
        });
      });
      setState({ step: "installed" });
    } catch (error) {
      setState({ step: "available", update, error: toMessage(error) });
    }
  };

  const restart = async () => {
    try {
      await relaunch();
    } catch (error) {
      setState({ step: "installed", error: toMessage(error) });
    }
  };

  return {
    state,
    percent: state.step === "downloading" ? formatPercent(state.downloaded, state.total) : null,
    checkForUpdate,
    install,
    restart,
  };
}
