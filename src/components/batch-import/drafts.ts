import { normalizeRelatedLinks } from "../../lib/asset-links.ts";
import { sourceName } from "../../lib/import-options.ts";
import type { SuggestedBoothModel, SuggestedBoothTagOrigins } from "@/lib/booth-product-info";
import type {
  ArchiveStrategy,
  AssetCategory,
  AssetLinkInput,
  ConflictStrategy,
  ImportOperation,
  ImportSourceInfo,
  ImportSourceKind,
  ImportTargetPreview,
  ManagedImportItemInput,
  ManagedImportItemResult,
} from "@/types";

/** One dropped file or folder on its way to becoming an asset. */
export type BatchDraft = {
  sourcePath: string;
  sourceInfo?: ImportSourceInfo;
  category: AssetCategory;
  operation: ImportOperation;
  archiveStrategy: ArchiveStrategy;
  conflictStrategy: ConflictStrategy;
  displayName: string;
  boothUrl: string;
  boothShopName: string;
  boothShopUrl: string;
  thumbnailUrl: string;
  note: string;
  modelIds: number[];
  tagIds: number[];
  relatedLinks: AssetLinkInput[];
  suggestedModels: SuggestedBoothModel[];
  suggestedTags: string[];
  suggestedTagOrigins: SuggestedBoothTagOrigins;
  boothFetch: "idle" | "loading" | "failed";
  confirmed: boolean;
};

const pathKey = (path: string) => path.trim().toLocaleLowerCase();

const createDraft = (sourcePath: string): BatchDraft => ({
  sourcePath,
  category: "accessory",
  operation: "move",
  archiveStrategy: "keepArchive",
  conflictStrategy: "cancel",
  displayName: "",
  boothUrl: "",
  boothShopName: "",
  boothShopUrl: "",
  thumbnailUrl: "",
  note: "",
  modelIds: [],
  tagIds: [],
  relatedLinks: [],
  suggestedModels: [],
  suggestedTags: [],
  suggestedTagOrigins: {},
  boothFetch: "idle",
  confirmed: false,
});

/** The drafts for these paths: known ones keep what was typed, the others start empty. */
export function draftsForPaths(current: readonly BatchDraft[], paths: readonly string[]) {
  const known = new Map(current.map((draft) => [pathKey(draft.sourcePath), draft]));
  return paths.map((path) => known.get(pathKey(path)) ?? createDraft(path));
}

/** Adds dropped paths to the ones that are already waiting; the same file counts once. */
export function mergePaths(current: readonly string[], dropped: readonly string[]) {
  const seen = new Set(current.map(pathKey));
  const merged = [...current];
  for (const path of dropped) {
    const key = pathKey(path);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(path);
  }
  return merged;
}

export function sourceKind(draft: BatchDraft): ImportSourceKind {
  if (draft.sourceInfo) return draft.sourceInfo.kind;
  const path = pathKey(draft.sourcePath);
  if (path.endsWith(".zip")) return "zip";
  if (path.endsWith(".unitypackage")) return "unityPackage";
  return "folder";
}

export const isSupported = (draft: BatchDraft) => draft.sourceInfo?.supported ?? true;

export const draftName = (draft: BatchDraft) =>
  draft.displayName.trim() || draft.sourceInfo?.name || sourceName(draft.sourcePath);

const textOrNull = (value: string) => value.trim() || null;

export const draftToInput = (draft: BatchDraft): ManagedImportItemInput => ({
  sourcePath: draft.sourcePath,
  category: draft.category,
  operation: draft.operation,
  archiveStrategy: sourceKind(draft) === "zip" ? draft.archiveStrategy : null,
  conflictStrategy: draft.conflictStrategy,
  displayName: textOrNull(draft.displayName),
  boothUrl: textOrNull(draft.boothUrl),
  boothShopName: textOrNull(draft.boothShopName),
  boothShopUrl: textOrNull(draft.boothShopUrl),
  thumbnailUrl: textOrNull(draft.thumbnailUrl),
  note: textOrNull(draft.note),
  modelIds: draft.modelIds,
  tagIds: draft.tagIds,
  relatedLinks: normalizeRelatedLinks(draft.relatedLinks),
});

/** Gives every draft the kind and the handling of one of them. A ZIP rule only reaches ZIP files. */
export const applyRulesToAll = (
  drafts: readonly BatchDraft[],
  { category, operation, archiveStrategy }: BatchDraft,
  withArchive: boolean,
) =>
  drafts.map((draft) => ({
    ...draft,
    category,
    operation,
    archiveStrategy:
      withArchive && sourceKind(draft) === "zip" ? archiveStrategy : draft.archiveStrategy,
  }));

/** The next draft that still needs a look, searched from the given one onwards and around. */
export function nextUnconfirmed(drafts: readonly BatchDraft[], fromPath: string | null) {
  const start = drafts.findIndex((draft) => draft.sourcePath === fromPath);
  for (let step = 1; step <= drafts.length; step += 1) {
    const draft = drafts[(start + step + drafts.length) % drafts.length];
    if (isSupported(draft) && !draft.confirmed) return draft;
  }
  return null;
}

/** Drafts that would replace something in the library. */
export const overwritingDrafts = (
  drafts: readonly BatchDraft[],
  previews: Readonly<Record<string, ImportTargetPreview>>,
) =>
  drafts.filter(
    (draft) =>
      isSupported(draft) &&
      draft.conflictStrategy === "overwrite" &&
      previews[draft.sourcePath]?.conflict,
  );

/** Adds what is not there yet; capital letters make no difference. */
export function mergeByName<T>(current: readonly T[], next: readonly T[], nameOf: (item: T) => string) {
  const seen = new Set(current.map((item) => nameOf(item).toLocaleLowerCase()));
  const merged = [...current];
  for (const item of next) {
    const key = nameOf(item).toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

/** The file is in the library folder, but the library does not know it. */
export const isMovedWithoutRecord = (result: ManagedImportItemResult) =>
  !result.success && result.failureStage === "dbRecord" && Boolean(result.finalPath);

export function reportTitle(results: readonly ManagedImportItemResult[]) {
  const added = results.filter((result) => result.success).length;
  const failed = results.length - added;
  if (failed === 0) return `加入了 ${added} 個素材`;
  if (added === 0) return "沒有加入任何素材";
  return `加入了 ${added} 個，${failed} 個沒有成功`;
}
