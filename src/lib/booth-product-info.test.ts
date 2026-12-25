import assert from "node:assert/strict";
import { test } from "node:test";

import { applyBoothProductInfo, withProductInfo } from "./booth-product-info.ts";

const model = (id: number, name: string, display_name: string | null = null) => ({
  id,
  name,
  display_name,
  sort_order: id,
  created_at: "",
});
const product = (title: string) => ({
  title,
  thumbnailUrl: null,
  shopName: null,
  shopUrl: null,
  tags: [],
  searchText: title,
});
const apply = (title: string, ...models: ReturnType<typeof model>[]) => {
  const { matchedModelIds, suggestedModels } = applyBoothProductInfo(product(title), models, []);
  return { matched: matchedModelIds, suggested: suggestedModels.map(({ name }) => name) };
};

test("a product finds its model under every name of that model", () => {
  assert.deepEqual(apply("しお専用ドレス / Sio", model(1, "Sio")), { matched: [1], suggested: [] });
  assert.deepEqual(apply("「桔梗」対応 着物", model(1, "Kikyo ver2")), { matched: [1], suggested: [] });
});

test("a model whose name only begins like another one is not that one", () => {
  assert.deepEqual(apply("オリジナル3Dモデル「しお」 - Sio", model(1, "Sion", "シオン")), {
    matched: [],
    suggested: ["Sio"],
  });
  assert.deepEqual(apply("「凪」 - Nagi", model(1, "Nagisa", "凪沙")), {
    matched: [],
    suggested: ["Nagi"],
  });
});

test("without models everything that is known is suggested", () => {
  assert.deepEqual(apply("マヌカ, 森羅 対応"), { matched: [], suggested: ["Manuka", "Shinra"] });
  assert.deepEqual(apply(""), { matched: [], suggested: [] });
});

test("a product page fills the form, but not over a typed name", () => {
  const form = { displayName: "", boothShopName: "舊店", boothShopUrl: "", thumbnailUrl: "", note: "x" };
  const info = { ...product("外套"), shopUrl: "https://shop.booth.pm", thumbnailUrl: "https://booth.pximg.net/1.jpg" };
  assert.deepEqual(withProductInfo(form, info), {
    displayName: "外套",
    boothShopName: "舊店",
    boothShopUrl: "https://shop.booth.pm",
    thumbnailUrl: "https://booth.pximg.net/1.jpg",
    note: "x",
  });
  assert.equal(withProductInfo({ ...form, displayName: "我的外套" }, info).displayName, "我的外套");
  assert.equal(withProductInfo(form, { ...info, title: null }).displayName, "");
});
