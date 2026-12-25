import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { create } from "zustand";

import {
  formatPercent,
  toMessage,
  updateErrorText,
} from "@/components/settings/utils";

type UpdateState =
  | { step: "idle" | "checking" | "current" }
  | { step: "available"; update: Update; error?: string }
  | { step: "downloading"; update: Update; downloaded: number; total: number | null }
  | { step: "ready"; update: Update; error?: string }
  | { step: "installing" }
  | { step: "failed"; error: string };

/** Lives outside the settings: closing them does not stop a download. */
const useUpdateStore = create<{ state: UpdateState }>(() => ({ state: { step: "idle" } }));
const setState = (state: UpdateState) => useUpdateStore.setState({ state });

/** Looks for a new version, fetches it, and installs it when that is wanted. */
export function useAppUpdate(appVersion: string | null) {
  const state = useUpdateStore((store) => store.state);

  const checkForUpdate = async () => {
    setState({ step: "checking" });
    try {
      const update = await check();
      setState(update ? { step: "available", update } : { step: "current" });
    } catch (error) {
      setState({ step: "failed", error: updateErrorText(toMessage(error), appVersion) });
    }
  };

  const download = async () => {
    if (state.step !== "available") return;
    const { update } = state;

    let downloaded = 0;
    let total: number | null = null;
    const show = () => setState({ step: "downloading", update, downloaded, total });
    show();
    try {
      await update.download((event: DownloadEvent) => {
        if (event.event === "Started") total = event.data.contentLength ?? null;
        if (event.event === "Progress") downloaded += event.data.chunkLength;
        show();
      });
      setState({ step: "ready", update });
    } catch (error) {
      setState({ step: "available", update, error: toMessage(error) });
    }
  };

  /** On Windows the installer closes the program and opens the new one, so nothing after it runs. */
  const install = async () => {
    if (state.step !== "ready") return;
    const { update } = state;

    setState({ step: "installing" });
    try {
      await update.install();
      await relaunch();
    } catch (error) {
      setState({ step: "ready", update, error: toMessage(error) });
    }
  };

  return {
    state,
    percent: state.step === "downloading" ? formatPercent(state.downloaded, state.total) : null,
    checkForUpdate,
    download,
    install,
  };
}
