import { flushSync } from "react-dom";

const pictureName = "asset-picture";
const pictureWait = 240;

const prefersStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const wait = (duration: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, duration));

/**
 * The place of the big picture carries the name while it is on screen, so that a picture cut at the
 * sides stays cut on its way; the row and the wall lend the name for one move.
 */
export const pictureTransitionStyle = { viewTransitionName: pictureName } as const;

const shownPicture = () => document.querySelector<HTMLImageElement>("[data-stage-picture]");
const shownFrame = () => document.querySelector<HTMLElement>("[data-stage-frame]");

type PictureEnds = {
  /** Where the picture comes from: the thumbnail that was chosen. */
  from?: HTMLElement | null;
  /** Where it goes when the big picture leaves; asked for after the change. */
  to?: () => HTMLElement | null;
};

/**
 * Changes the asset on screen. A chosen thumbnail grows into the big picture, and on the way
 * back the big picture returns to its thumbnail. With neither, the pictures change in place.
 */
export function changePicture(change: () => void, { from, to }: PictureEnds = {}) {
  if (typeof document.startViewTransition !== "function" || prefersStill() || document.hidden) {
    // The place to go back to is only there once the change is on the page.
    flushSync(change);
    to?.();
    return;
  }

  if (from) {
    shownFrame()?.style.setProperty("view-transition-name", "none");
    from.style.setProperty("view-transition-name", pictureName);
  }

  let target: HTMLElement | null = null;
  const transition = document.startViewTransition(async () => {
    from?.style.removeProperty("view-transition-name");
    flushSync(change);
    const picture = shownPicture();
    if (picture) {
      await Promise.race([picture.decode().catch(() => undefined), wait(pictureWait)]);
      return;
    }
    target = to?.() ?? null;
    target?.style.setProperty("view-transition-name", pictureName);
  });
  transition.finished
    .catch(() => undefined)
    .finally(() => target?.style.removeProperty("view-transition-name"));
}
