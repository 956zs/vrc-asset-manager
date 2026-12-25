import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { useAssetStore } from "./asset-store.ts";

type Answer = (args: Record<string, unknown>) => unknown;

const initial = useAssetStore.getInitialState();
let answers: Record<string, Answer> = {};
const store = () => useAssetStore.getState();
const asset = (id: number) => ({
  id,
  name: `素材 ${id}`,
  displayName: null,
  category: "accessory",
  filePath: `D:/Library/${id}`,
  models: [],
  tags: [],
  relatedLinks: [],
  fileExists: true,
});
const settings = { rootPath: "D:/Library", avatarFolder: "", accessoryFolder: "", worldFolder: "", updatedAt: "" };
/** An answer that comes when the test lets it. */
const later = () => {
  let give = (_value: unknown) => {};
  const promise = new Promise((resolve) => {
    give = resolve;
  });
  return { promise, give: (value: unknown) => give(value) };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  useAssetStore.setState(initial, true);
  answers = {
    get_models: () => [{ id: 1, name: "Kikyo", displayName: null, sortOrder: 1, createdAt: "" }],
    get_tags: () => [],
    get_assets: () => [asset(1), asset(2)],
    get_library_settings: () => settings,
    get_booth_shop_options: () => [],
  };
  Object.assign(globalThis, {
    window: {
      __TAURI_INTERNALS__: {
        invoke: async (command: string, args: Record<string, unknown>) => {
          const answer = answers[command];
          if (!answer) throw new Error(`${command} is not expected`);
          return answer(args);
        },
      },
    },
  });
});

test("a search that is typed while the library opens does not keep it closed", async () => {
  const first = later();
  answers.get_assets = ({ filters }) =>
    (filters as { search?: string }).search ? [asset(2)] : first.promise;

  const opening = store().loadAll();
  store().setSearchFilter("2");
  await settle();
  first.give([asset(1), asset(2)]);
  await opening;

  assert.deepEqual(store().librarySettings, settings);
  assert.equal(store().models.length, 1);
  assert.deepEqual(store().assets.map(({ id }) => id), [2]);
  assert.equal(store().loading, false);
});

test("a library that cannot be read says why, typed search or not", async () => {
  answers.get_models = () => Promise.reject("打不開資料庫");
  const opening = store().loadAll();
  store().setSearchFilter("2");
  await opening;
  await settle();

  assert.equal(store().loadFailure, "打不開資料庫");
  assert.equal(store().loading, false);
});

test("a deleted asset leaves the screen before the list is read again", async () => {
  await store().loadAll();
  store().selectAsset(1);
  let selectedWhileReading: number | null = -1;
  answers.delete_asset = () => null;
  answers.get_assets = () => {
    selectedWhileReading = store().selectedAssetId;
    return [asset(2)];
  };

  await store().deleteAsset(1);

  assert.equal(selectedWhileReading, null);
  assert.equal(store().saving, false);
});

test("an edit that is not saved is only left after an answer", () => {
  store().selectAsset(1);
  store().leaveEdit(() => store().selectAsset(2));
  assert.equal(store().selectedAssetId, 2);

  store().setUnsavedEdit(true);
  store().leaveEdit(() => store().selectAsset(1));
  assert.equal(store().selectedAssetId, 2);
  store().answerLeaveEdit(false);
  assert.equal(store().selectedAssetId, 2);
  assert.equal(store().unsavedEdit, true);

  store().leaveEdit(() => store().selectAsset(1));
  store().answerLeaveEdit(true);
  assert.equal(store().selectedAssetId, 1);
  assert.equal(store().waitingToLeave, null);
});

test("editing the asset that is being edited changes nothing", () => {
  store().selectAsset(1);
  store().openRelatedAssetSearch(1);
  store().requestAssetEdit(1);
  assert.equal(store().editingAssetRequestId, 1);
  assert.equal(store().relatedAssetSearchId, null);

  store().clearAssetEditRequest();
  store().setUnsavedEdit(true);
  store().requestAssetEdit(1);
  assert.equal(store().editingAssetRequestId, null);
  assert.equal(store().waitingToLeave, null);

  store().requestAssetEdit(2);
  assert.equal(store().selectedAssetId, 1);
  store().answerLeaveEdit(true);
  assert.equal(store().editingAssetRequestId, 2);
});
