import assert from "node:assert/strict";
import test from "node:test";
import { releaseNotesText } from "./release-notes-text.ts";

test("the notes of a version are its own text, without empty sections", () => {
  const notes = releaseNotesText("0.2.0-beta.3") ?? "";

  assert.ok(notes.startsWith("內建更新內容\n\n這版加入 首次開啟更新內容，"));
  assert.ok(notes.includes("\n\n新功能\n- 更新到新版後，app 會自動顯示更新內容視窗"));
  assert.ok(notes.includes("\n\n需要注意\n- "));
  assert.ok(!notes.includes("修正\n"));
});

test("a tag finds the same notes as its version", () => {
  assert.equal(releaseNotesText("v0.2.0-beta.5"), releaseNotesText("0.2.0-beta.5"));
});

test("a version without notes has no text", () => {
  assert.equal(releaseNotesText("99.0.0"), null);
});
