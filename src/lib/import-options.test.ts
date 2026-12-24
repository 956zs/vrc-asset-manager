import assert from "node:assert/strict";
import { test } from "node:test";

import { formatFileSize, sourceName, targetText } from "./import-options.ts";

const preview = (targetPath: string | null, message: string | null = null) => ({
  sourcePath: "D:/Downloads/Fox.zip",
  targetPath,
  conflict: false,
  message,
});

test("shows the target from the library's folder on", () => {
  assert.equal(
    targetText(preview("D:\\VRChat\\Library\\Avatars\\Fox.zip"), "D:\\VRChat\\Library\\"),
    "Avatars\\Fox.zip",
  );
  assert.equal(targetText(preview("/home/a/library/Worlds/Moon"), "/home/a/library"), "Worlds/Moon");
});

test("keeps the whole path outside the library and next to it", () => {
  assert.equal(targetText(preview("E:/Other/Fox.zip"), "D:/Library"), "E:/Other/Fox.zip");
  assert.equal(targetText(preview("D:/Library2/Fox.zip"), "D:/Library"), "D:/Library2/Fox.zip");
  assert.equal(targetText(preview("D:/Library/Fox.zip"), null), "D:/Library/Fox.zip");
});

test("says why there is no target", () => {
  assert.equal(targetText(preview(null, "請先設定根目錄"), "D:/Library"), "請先設定根目錄");
  assert.equal(targetText(preview(null), "D:/Library"), "算不出目的地");
  assert.equal(targetText(null, null), "");
});

test("takes the last part of a path as the name", () => {
  assert.equal(sourceName("D:\\Downloads\\Fox.zip"), "Fox.zip");
  assert.equal(sourceName("/home/a/Fox/"), "Fox");
  assert.equal(sourceName(""), "");
});

test("writes file sizes in the fitting unit", () => {
  assert.equal(formatFileSize(0), "0 B");
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(1536), "1.5 KB");
  assert.equal(formatFileSize(48 * 1024 * 1024), "48 MB");
  assert.equal(formatFileSize(null), "");
  assert.equal(formatFileSize(-1), "");
  assert.equal(formatFileSize(Number.NaN), "");
});
