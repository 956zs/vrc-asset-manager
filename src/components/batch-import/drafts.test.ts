import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyRulesToAll,
  draftName,
  draftsForPaths,
  draftToInput,
  isMovedWithoutRecord,
  isSupported,
  mergeByName,
  mergePaths,
  nextUnconfirmed,
  overwritingDrafts,
  reportTitle,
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
    [draftToInput(zip).archiveStrategy, draftToInput(folder).archiveStrategy],
    ["keepArchive", null],
  );
  const input = draftToInput({ ...zip, note: "  ", boothUrl: " https://booth.pm/1 ", relatedLinks: [{ label: "", url: "" }] });
  assert.deepEqual([input.note, input.boothUrl, input.relatedLinks], [null, "https://booth.pm/1", []]);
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
  const preview = (path: string, conflict: boolean) => ({ sourcePath: path, targetPath: path, conflict, message: null });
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
