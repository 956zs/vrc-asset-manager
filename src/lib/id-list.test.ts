import assert from "node:assert/strict";
import { test } from "node:test";

import { moveId } from "./id-list.ts";

test("moves an id forward and back", () => {
  assert.deepEqual(moveId([1, 2, 3, 4], 1, 2), [2, 3, 1, 4]);
  assert.deepEqual(moveId([1, 2, 3, 4], 4, 0), [4, 1, 2, 3]);
});

test("keeps the place inside the list", () => {
  assert.deepEqual(moveId([1, 2, 3], 2, -5), [2, 1, 3]);
  assert.deepEqual(moveId([1, 2, 3], 2, 99), [1, 3, 2]);
});

test("leaves the order alone for an unknown id and an empty list", () => {
  assert.deepEqual(moveId([1, 2], 9, 0), [1, 2]);
  assert.deepEqual(moveId([], 1, 0), []);
});

test("does not change the list it is given", () => {
  const ids = [1, 2, 3];
  moveId(ids, 1, 2);
  assert.deepEqual(ids, [1, 2, 3]);
});
