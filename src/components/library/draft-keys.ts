type DraftKeyOptions = {
  hasChanges: boolean;
  saving: boolean;
  save: () => void;
  cancel: () => void;
};

type DraftKeyEvent = Pick<
  KeyboardEvent,
  "ctrlKey" | "defaultPrevented" | "key" | "metaKey" | "preventDefault" | "repeat"
>;

/** Ctrl+S saves the form of an asset, Escape does the same as its 取消. */
export function handleDraftKey(
  event: DraftKeyEvent,
  { hasChanges, saving, save, cancel }: DraftKeyOptions,
) {
  // A menu or a question that Escape has just closed is gone by now.
  if (event.defaultPrevented || event.repeat) return;

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    if (hasChanges && !saving) save();
  } else if (event.key === "Escape") {
    event.preventDefault();
    if (!saving) cancel();
  }
}
