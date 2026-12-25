import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { useAssetStore } from "../../stores/asset-store.ts";
import { handleDraftKey } from "./draft-keys.ts";

const initial = useAssetStore.getInitialState();
const store = () => useAssetStore.getState();

/** A form with something typed into it, and what the keys did to it. */
const openForm = (state: { hasChanges?: boolean; saving?: boolean } = {}) => {
  const form = { note: "typed", open: true, saved: 0 };
  const hasChanges = state.hasChanges ?? true;
  store().setUnsavedEdit(hasChanges);
  const press = (key: string, more: Partial<Parameters<typeof handleDraftKey>[0]> = {}) => {
    let prevented = false;
    handleDraftKey(
      {
        key,
        ctrlKey: false,
        metaKey: false,
        repeat: false,
        defaultPrevented: false,
        preventDefault: () => {
          prevented = true;
        },
        ...more,
      },
      {
        hasChanges,
        saving: state.saving ?? false,
        save: () => {
          form.saved += 1;
        },
        cancel: () =>
          store().leaveEdit(() => {
            form.note = "";
            form.open = false;
          }),
      },
    );
    return prevented;
  };
  return { form, press };
};

beforeEach(() => useAssetStore.setState(initial, true));

test("Escape asks before it drops what was typed", () => {
  const { form, press } = openForm();

  press("Escape");
  assert.notEqual(store().waitingToLeave, null);
  assert.deepEqual(form, { note: "typed", open: true, saved: 0 });

  store().answerLeaveEdit(false);
  assert.deepEqual(form, { note: "typed", open: true, saved: 0 });

  press("Escape");
  store().answerLeaveEdit(true);
  assert.deepEqual(form, { note: "", open: false, saved: 0 });
});

test("Escape closes a form without changes at once", () => {
  const { form, press } = openForm({ hasChanges: false });
  assert.equal(press("Escape"), true);
  assert.equal(form.open, false);
  assert.equal(store().waitingToLeave, null);
});

test("a key that something else has used, or that is held down, does nothing", () => {
  const { form, press } = openForm({ hasChanges: false });
  press("Escape", { defaultPrevented: true });
  press("Escape", { repeat: true });
  assert.equal(press("a"), false);
  assert.equal(form.open, true);
});

test("while an edit is being saved neither key does anything", () => {
  const { form, press } = openForm({ saving: true });
  press("Escape");
  press("s", { ctrlKey: true });
  assert.equal(store().waitingToLeave, null);
  assert.deepEqual(form, { note: "typed", open: true, saved: 0 });
});

test("Ctrl+S and Cmd+S save, but only when something was changed", () => {
  const changed = openForm();
  assert.equal(changed.press("S", { ctrlKey: true }), true);
  changed.press("s", { metaKey: true });
  changed.press("s");
  assert.equal(changed.form.saved, 2);

  const same = openForm({ hasChanges: false });
  assert.equal(same.press("s", { ctrlKey: true }), true);
  assert.equal(same.form.saved, 0);
});
