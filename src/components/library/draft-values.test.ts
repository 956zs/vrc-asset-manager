import assert from "node:assert/strict";
import { test } from "node:test";

import {
  emptyAssetDraftValues,
  followAsset,
  hasDraftChanges,
  toAssetDraftValues,
  type AssetDraftValues,
} from "./draft-values.ts";

const values = (part: Partial<AssetDraftValues> = {}) => ({ ...emptyAssetDraftValues, ...part });

test("an asset without details gives empty fields", () => {
  const draft = toAssetDraftValues({
    id: 1,
    name: "Fox",
    display_name: null,
    category: "avatar",
    file_path: "D:/Fox",
    booth_url: null,
    booth_shop_name: null,
    booth_shop_url: null,
    thumbnail_url: null,
    note: null,
    created_at: "",
    updated_at: "",
    models: [],
    tags: [],
    related_links: [],
    file_exists: true,
  });
  assert.deepEqual(draft, values({ filePath: "D:/Fox" }));
});

test("changes are seen in every kind of field, the order of tags is none", () => {
  const original = values({ tagIds: [1, 2] });
  assert.equal(hasDraftChanges(original, original), false);
  assert.equal(hasDraftChanges(values({ tagIds: [2, 1] }), original), false);
  assert.equal(hasDraftChanges(values({ tagIds: [1] }), original), true);
  assert.equal(hasDraftChanges(values({ tagIds: [1, 2], note: "x" }), original), true);
  const link = { label: "a", url: "https://example.com" };
  assert.equal(hasDraftChanges(values({ tagIds: [1, 2], relatedLinks: [link] }), original), true);
});

test("a reload keeps what was typed and brings the rest", () => {
  const before = values({ note: "舊" });
  const after = values({ note: "舊", boothShopName: "ねこまる商店", tagIds: [3] });
  const typed = values({ note: "新", displayName: "外套" });

  const draft = followAsset(typed, before, after);

  assert.deepEqual(draft, values({
    note: "新",
    displayName: "外套",
    boothShopName: "ねこまる商店",
    tagIds: [3],
  }));
  assert.equal(hasDraftChanges(followAsset(before, before, after), after), false);
});
