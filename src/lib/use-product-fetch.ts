import { useCallback, useRef, useState } from "react";

import { fetchBoothProductInfo } from "@/lib/booth-product-info";
import type { BoothProductInfo } from "@/types";

/** Fetches the product of a form. An answer that arrives after the form has moved on is dropped. */
export function useProductFetch() {
  const round = useRef(0);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  const forget = useCallback(() => {
    round.current += 1;
    setState("idle");
  }, []);
  const fetchProduct = async (boothUrl: string, use: (info: BoothProductInfo) => void) => {
    if (!boothUrl.trim()) return;

    round.current += 1;
    const own = round.current;
    setState("loading");
    const info = await fetchBoothProductInfo(boothUrl).catch(() => null);
    if (round.current !== own) return;
    if (info) use(info);
    setState(info ? "idle" : "failed");
  };

  return { state, forget, fetchProduct };
}
