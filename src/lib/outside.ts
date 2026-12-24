import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";

import { invokeTauri } from "@/lib/tauri-runtime";

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Shows the file in the system's file manager. */
export async function openLocation(path: string) {
  if (!path.trim()) return;

  try {
    await invokeTauri("open_file_location", { path });
  } catch (error) {
    toast.error("打不開這個位置", { description: reasonOf(error) });
  }
}

/** Opens an address in the browser. */
export async function openLink(url: string) {
  if (!url.trim()) return;

  try {
    await openUrl(url.trim());
  } catch (error) {
    toast.error("打不開這個連結", { description: reasonOf(error) });
  }
}
