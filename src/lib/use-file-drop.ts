import { useEffect, useRef, useState } from "react";

import { isTauriRuntime } from "@/lib/tauri-runtime";

/** Files dragged onto the window: true while they hover, then their paths. */
export function useFileDrop(onDrop: (paths: string[]) => void) {
  const [dragging, setDragging] = useState(false);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let stopped = false;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/webview")
      .then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent(({ payload }) => {
          setDragging(payload.type === "enter" || payload.type === "over");
          if (payload.type === "drop" && payload.paths.length > 0) dropRef.current(payload.paths);
        }),
      )
      .then((stop) => {
        if (stopped) stop();
        else unlisten = stop;
      })
      .catch((error) => console.warn("Failed to register Tauri drag/drop handler", error));

    return () => {
      stopped = true;
      unlisten?.();
    };
  }, []);

  return dragging;
}
