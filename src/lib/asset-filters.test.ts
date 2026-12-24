import assert from "node:assert/strict";
import { test } from "node:test";
import { activeFilters, emptyFilters } from "./asset-filters.ts";

const names = {
  models: [
    { id: 1, name: "yakitsune", display_name: "夜狐" },
    { id: 2, name: "月兔", display_name: null },
  ],
  tags: [{ id: 7, name: "發光" }],
};

test("nothing is active without filters", () => {
  assert.deepEqual(activeFilters(emptyFilters, names), []);
  assert.deepEqual(activeFilters({ ...emptyFilters, search: "   " }, names), []);
});

test("every filter is named and can be taken away alone", () => {
  const filters = {
    ...emptyFilters,
    search: " 外套 ",
    category: "accessory" as const,
    modelIds: [1, 2],
    tagIds: [7],
    shopFilters: [{ name: "月面工房", url: null }],
    statusFilters: ["missingNote" as const],
  };
  const active = activeFilters(filters, names);
  assert.deepEqual(
    active.map((item) => item.label),
    ["「外套」", "夜狐", "月兔", "配件", "發光", "月面工房", "沒有備註"],
  );
  assert.deepEqual(active[1].rest, { ...filters, modelIds: [2] });
  assert.deepEqual(active[3].rest, { ...filters, category: null });
  assert.deepEqual(active[5].rest.shopFilters, []);
  assert.deepEqual(active[6].rest.statusFilters, []);
});

test("a model or tag that is gone still has a word", () => {
  const active = activeFilters({ ...emptyFilters, modelIds: [99], tagIds: [98] }, names);
  assert.deepEqual(active.map((item) => item.label), ["模型", "標籤"]);
});
