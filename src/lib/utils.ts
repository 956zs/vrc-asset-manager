import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Without this the two text sizes of our own would be taken for text colours. */
const mergeClasses = extendTailwindMerge({
  extend: { theme: { text: ["title", "display"] } },
});

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs));
}
