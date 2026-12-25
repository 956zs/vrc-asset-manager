import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyRulesToAll,
  conflictStrategyOf,
  draftName,
  draftsForPaths,
  draftsToAdd,
  draftToInput,
  isMovedWithoutRecord,
  isSupported,
  mergeByName,
  mergePaths,
  nextUnconfirmed,
  overwritingDrafts,
  pathsAfterImport,
  reportTitle,
  sharedTargets,
  sourceKind,
  type BatchDraft,
} from "./drafts.ts";

const drafts = (...paths: string[]) => draftsForPaths([], paths);
const change = (list: BatchDraft[], index: number, patch: Partial<BatchDraft>) =>
  list.map((draft, at) => (at === index ? { ...draft, ...patch } : draft));
const unsupported = (path: string) => ({
  sourcePath: path,
  name: path,
  kind: "unsupported" as const,
  supported: false,
  message: "不支援",
});
const result = (success: boolean, stage: "preflight" | "fileOperation" | "dbRecord" | null = null, finalPath: string | null = null) => ({
  sourcePath: "D:/a.zip",
  success,
  asset: null,
  finalPath,
  operation: "move",
  failureStage: stage,
  message: "",
  warning: null,
});
const preview = (path: string, conflict: boolean, targetPath: string | null = path) => ({
  sourcePath: path,
  targetPath,
  conflict,
  message: null,
});

test("dropping more files keeps what was typed for the first ones", () => {
  const typed = change(drafts("D:/a.zip"), 0, { displayName: "外套" });
  const next = draftsForPaths(typed, ["D:/A.ZIP", "D:/b"]);
  assert.deepEqual(next.map((draft) => draft.displayName), ["外套", ""]);
  assert.deepEqual(draftsForPaths(typed, []), []);
});

test("a path counts once, an empty one not at all", () => {
  assert.deepEqual(mergePaths(["D:/a.zip"], ["d:/A.zip", " ", "D:/b", "D:/b"]), ["D:/a.zip", "D:/b"]);
  assert.deepEqual(mergePaths([], []), []);
});

test("the kind comes from the program, before that from the name", () => {
  const [zip, unity, folder] = drafts("D:/a.ZIP", "D:/b.unitypackage", "D:/c");
  assert.deepEqual([zip, unity, folder].map(sourceKind), ["zip", "unityPackage", "folder"]);
  const text = { ...folder, sourceInfo: unsupported("D:/c.txt") };
  assert.equal(sourceKind(text), "unsupported");
  assert.equal(isSupported(text), false);
  assert.equal(isSupported(folder), true);
});

test("the name is the typed one, else the file's", () => {
  const [draft] = drafts("D:\\Downloads\\coat.zip");
  assert.equal(draftName(draft), "coat.zip");
  assert.equal(draftName({ ...draft, displayName: "  " }), "coat.zip");
  assert.equal(draftName({ ...draft, displayName: " 外套 " }), "外套");
});

test("empty fields are sent as nothing, the ZIP rule only for a ZIP", () => {
  const [zip, folder] = drafts("D:/a.zip", "D:/b");
  assert.deepEqual(
    [draftToInput(zip, "cancel").archiveStrategy, draftToInput(folder, "cancel").archiveStrategy],
    ["keepArchive", null],
  );
  const input = draftToInput({ ...zip, note: "  ", boothUrl: " https://booth.pm/1 ", relatedLinks: [{ label: "", url: "" }] }, "rename");
  assert.deepEqual([input.note, input.boothUrl, input.relatedLinks], [null, "https://booth.pm/1", []]);
  assert.equal(input.conflictStrategy, "rename");
});

test("one set of rules reaches every draft and leaves the rest alone", () => {
  const list = change(drafts("D:/a.zip", "D:/b", "D:/c.zip"), 0, {
    category: "avatar",
    operation: "copy",
    archiveStrategy: "extract",
    note: "x",
  });
  const all = applyRulesToAll(list, list[0], true);
  assert.deepEqual(all.map((draft) => draft.category), ["avatar", "avatar", "avatar"]);
  assert.deepEqual(all.map((draft) => draft.archiveStrategy), ["extract", "keepArchive", "extract"]);
  assert.deepEqual(all.map((draft) => draft.note), ["x", "", ""]);
  assert.equal(applyRulesToAll(list, list[1], false)[0].archiveStrategy, "extract");
});

test("a rule for all takes back what was decided about another target", () => {
  const list = drafts("D:/a.zip", "D:/b.zip").map((draft) => ({
    ...draft,
    conflictStrategy: "overwrite" as const,
  }));
  const strategies = (from: BatchDraft) =>
    applyRulesToAll(list, from, true).map((draft) => draft.conflictStrategy);
  assert.deepEqual(strategies(list[0]), ["overwrite", "overwrite"]);
  assert.deepEqual(strategies({ ...list[0], category: "avatar" }), ["cancel", "cancel"]);
  assert.deepEqual(strategies({ ...list[0], archiveStrategy: "extract" }), ["cancel", "cancel"]);
});

test("files that would get the same name are found, and never replace each other", () => {
  const list = change(drafts("a/Dress.zip", "b/Dress.zip", "c/Hat.zip"), 1, { conflictStrategy: "overwrite" });
  const previews = {
    "a/Dress.zip": preview("a/Dress.zip", false, "L:/Dress.zip"),
    "b/Dress.zip": preview("b/Dress.zip", true, "L:/dress.ZIP"),
    "c/Hat.zip": preview("c/Hat.zip", false, null),
  };
  const shared = sharedTargets(list, previews);
  assert.deepEqual([...shared], ["a/Dress.zip", "b/Dress.zip"]);
  assert.deepEqual(list.map((draft) => conflictStrategyOf(draft, previews, shared)), ["cancel", "cancel", "cancel"]);
  assert.equal(conflictStrategyOf({ ...list[0], conflictStrategy: "rename" }, previews, shared), "rename");
  assert.deepEqual(overwritingDrafts(list, previews), []);

  const other = change(list, 0, { sourceInfo: unsupported("a/Dress.zip") });
  assert.equal(sharedTargets(other, previews).size, 0);
  assert.equal(sharedTargets(list, {}).size, 0);
});

test("a choice for a conflict that is not on screen is not sent", () => {
  const [draft] = change(drafts("a"), 0, { conflictStrategy: "overwrite" });
  assert.equal(conflictStrategyOf(draft, { a: preview("a", false) }, new Set()), "cancel");
  assert.equal(conflictStrategyOf(draft, {}, new Set()), "cancel");
  assert.equal(conflictStrategyOf(draft, { a: preview("a", true) }, new Set()), "overwrite");
});

test("a file that stays on 不加入 is not added", () => {
  const same = drafts("a/Fox.zip", "b/Fox.zip");
  const previews = {
    "a/Fox.zip": preview("a/Fox.zip", false, "L:/Fox.zip"),
    "b/Fox.zip": preview("b/Fox.zip", false, "L:/Fox.zip"),
    "c/Hat.zip": preview("c/Hat.zip", true),
    "d/Coat.zip": preview("d/Coat.zip", false),
  };
  const added = (list: BatchDraft[]) => draftsToAdd(list, previews).map((draft) => draft.sourcePath);
  assert.deepEqual(added(same), []);
  assert.deepEqual(added(change(same, 1, { conflictStrategy: "rename" })), ["b/Fox.zip"]);
  assert.deepEqual(added(change(same, 1, { conflictStrategy: "overwrite" })), []);
  assert.deepEqual(added(same.slice(0, 1)), ["a/Fox.zip"]);

  const others = drafts("c/Hat.zip", "d/Coat.zip", "e/unknown", "f/text");
  assert.deepEqual(added(change(others, 3, { sourceInfo: unsupported("f/text") })), ["d/Coat.zip", "e/unknown"]);
  assert.deepEqual(added(change(others.slice(0, 1), 0, { conflictStrategy: "overwrite" })), ["c/Hat.zip"]);
  assert.deepEqual(added([]), []);
});

test("files dropped during an import wait for the next one", () => {
  assert.deepEqual(pathsAfterImport(["D:/a.zip", "D:/b.zip"], ["D:/a.zip"]), ["D:/b.zip"]);
  assert.deepEqual(pathsAfterImport(["D:/A.ZIP"], ["D:/a.zip"]), []);
  assert.deepEqual(pathsAfterImport([], []), []);
});

test("the next draft to look at is searched around the end", () => {
  let list = drafts("a", "b", "c");
  assert.equal(nextUnconfirmed(list, "a")?.sourcePath, "b");
  list = change(list, 1, { sourceInfo: unsupported("b") });
  assert.equal(nextUnconfirmed(list, "a")?.sourcePath, "c");
  list = change(list, 2, { confirmed: true });
  assert.equal(nextUnconfirmed(list, "c")?.sourcePath, "a");
  assert.equal(nextUnconfirmed(change(list, 0, { confirmed: true }), "a"), null);
  assert.equal(nextUnconfirmed(list, null)?.sourcePath, "a");
  assert.equal(nextUnconfirmed([], null), null);
});

test("only a chosen overwrite with a real conflict replaces something", () => {
  const list = change(change(drafts("a", "b", "c"), 0, { conflictStrategy: "overwrite" }), 1, { conflictStrategy: "overwrite" });
  const previews = { a: preview("a", true), b: preview("b", false), c: preview("c", true) };
  assert.deepEqual(overwritingDrafts(list, previews).map((draft) => draft.sourcePath), ["a"]);
  assert.deepEqual(overwritingDrafts(list, {}), []);
});

test("names are merged without looking at capital letters", () => {
  assert.deepEqual(mergeByName(["Hat"], ["hat", "Coat", "coat"], (name) => name), ["Hat", "Coat"]);
  assert.deepEqual(mergeByName([], [], String), []);
});

test("the report says what happened", () => {
  assert.equal(reportTitle([result(true), result(true)]), "加入了 2 個素材");
  assert.equal(reportTitle([result(true), result(false)]), "加入了 1 個，1 個沒有成功");
  assert.equal(reportTitle([result(false)]), "沒有加入任何素材");
  assert.equal(isMovedWithoutRecord(result(false, "dbRecord", "D:/x")), true);
  assert.equal(isMovedWithoutRecord(result(false, "dbRecord")), false);
  assert.equal(isMovedWithoutRecord(result(true, null, "D:/x")), false);
});
