import assert from "node:assert/strict";
import { test } from "node:test";

import { assetsAfter, fittingAccessories } from "./asset-fit.ts";

const model = (id: number, name: string, displayName: string | null = null) => ({
  id,
  name,
  display_name: displayName,
  sort_order: id,
  created_at: "",
});
const fox = model(1, "NightFox", "夜狐");
const bear = model(2, "Bear");

const avatar = { id: 10, category: "avatar" as const, models: [fox] };
const library = [
  avatar,
  { id: 11, category: "accessory" as const, models: [fox, bear] },
  { id: 12, category: "accessory" as const, models: [fox] },
  { id: 13, category: "accessory" as const, models: [bear] },
  { id: 14, category: "world" as const, models: [fox] },
  { id: 15, category: "accessory" as const, models: [] },
];

test("counts only accessories made for the model", () => {
  assert.deepEqual(fittingAccessories(avatar, library), [
    { modelId: 1, label: "夜狐", count: 2 },
  ]);
});

test("counts every model of a pack on its own", () => {
  assert.deepEqual(fittingAccessories({ ...avatar, models: [bear, fox] }, library), [
    { modelId: 2, label: "Bear", count: 2 },
    { modelId: 1, label: "夜狐", count: 2 },
  ]);
});

test("is empty without a model, without a match and for anything but an avatar", () => {
  assert.deepEqual(fittingAccessories({ ...avatar, models: [] }, library), []);
  assert.deepEqual(fittingAccessories(avatar, []), []);
  assert.deepEqual(fittingAccessories(library[1], library), []);
});

test("starts with the asset after the current one and leaves it out", () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  assert.deepEqual(assetsAfter(items, 2).map((item) => item.id), [3, 4, 1]);
  assert.deepEqual(assetsAfter(items, 4).map((item) => item.id), [1, 2, 3]);
  assert.deepEqual(assetsAfter(items, 9), items);
  assert.deepEqual(assetsAfter([], 1), []);
});
