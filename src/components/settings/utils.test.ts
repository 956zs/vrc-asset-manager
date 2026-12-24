import assert from "node:assert/strict";
import { test } from "node:test";

import {
  folderNames,
  formatPercent,
  healthText,
  issueLabel,
  issueName,
  sameFolderNames,
  toMessage,
  updateErrorText,
} from "./utils.ts";

const issue = {
  assetId: 1,
  name: "coat.zip",
  displayName: null,
  filePath: "D:/coat.zip",
  status: "missing",
  message: "",
};
const summary = (total: number, issues: (typeof issue)[]) => ({
  total,
  ok: total - issues.length,
  missing: issues.length,
  unreadable: 0,
  emptyFiles: 0,
  emptyDirectories: 0,
  unsupported: 0,
  issues,
});

test("a missing release list is explained, other errors stay as they are", () => {
  assert.match(updateErrorText("Could not fetch a valid release JSON", "0.2.0-beta.5"), /測試版/);
  assert.match(updateErrorText("404", "1.0.0"), /稍後再試/);
  assert.match(updateErrorText("404", null), /稍後再試/);
  assert.equal(updateErrorText("signature mismatch", "1.0.0"), "signature mismatch");
});

test("percent stays between nothing and 100", () => {
  assert.deepEqual(
    [formatPercent(0, 10), formatPercent(5, 10), formatPercent(20, 10)],
    [0, 50, 100],
  );
  assert.deepEqual([formatPercent(5, null), formatPercent(5, 0)], [null, null]);
});

test("the check says how many files are wrong", () => {
  assert.equal(healthText(summary(0, [])), "素材庫還是空的");
  assert.equal(healthText(summary(12, [])), "12 個素材的檔案都沒有問題");
  assert.equal(healthText(summary(12, [issue])), "1 個素材的檔案有問題");
});

test("issues have a name and a word", () => {
  assert.equal(issueName(issue), "coat.zip");
  assert.equal(issueName({ ...issue, displayName: "外套" }), "外套");
  assert.deepEqual([issueLabel("missing"), issueLabel("locked"), issueLabel("")], ["找不到", "locked", ""]);
});

test("folder names come from the settings, before that from the defaults", () => {
  const names = folderNames(null);
  assert.equal(names.accessoryFolder, "素體配件");
  const settings = { rootPath: "D:/", avatarFolder: "A", accessoryFolder: "B", worldFolder: "C", updatedAt: "" };
  assert.deepEqual(folderNames(settings), { avatarFolder: "A", accessoryFolder: "B", worldFolder: "C" });
  assert.equal(sameFolderNames(names, folderNames(null)), true);
  assert.equal(sameFolderNames(names, { ...names, worldFolder: "" }), false);
});

test("an error is its message", () => {
  assert.deepEqual([toMessage(new Error("x")), toMessage("y"), toMessage(null)], ["x", "y", "null"]);
});
