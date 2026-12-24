import { useEffect, useMemo, useState } from "react";

import {
  applyRulesToAll,
  draftsForPaths,
  draftToInput,
  isSupported,
  mergeByName,
  nextUnconfirmed,
  overwritingDrafts,
  sourceKind,
  type BatchDraft,
} from "@/components/batch-import/drafts";
import {
  applyBoothProductInfo,
  fetchBoothProductInfo,
  mergeBoothTagOrigins,
  mergeIds,
  type SuggestedBoothModel,
} from "@/lib/booth-product-info";
import { suggestedTagColor } from "@/lib/sensitive-content";
import { useAssetStore } from "@/stores/asset-store";
import type { ImportTargetPreview, SourceContentList } from "@/types";

type BatchImportInput = {
  open: boolean;
  paths: readonly string[];
};

const sameText = (left: string, right: string) =>
  left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();

/** Everything about the dropped files between the drop and the report. */
export function useBatchImport({ open, paths }: BatchImportInput) {
  const store = useAssetStore();
  const { models, tags, inspectImportSources, previewManagedImportTarget } = store;
  const rootPath = store.librarySettings?.rootPath ?? null;
  const [drafts, setDrafts] = useState<BatchDraft[]>([]);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, ImportTargetPreview>>({});
  const [contents, setContents] = useState<Record<string, SourceContentList>>({});
  const [contentsPath, setContentsPath] = useState<string | null>(null);

  const change = (path: string, patch: Partial<BatchDraft> | ((draft: BatchDraft) => Partial<BatchDraft>)) =>
    setDrafts((list) =>
      list.map((draft) =>
        draft.sourcePath === path
          ? { ...draft, ...(typeof patch === "function" ? patch(draft) : patch) }
          : draft,
      ),
    );

  useEffect(() => {
    if (open) {
      setDrafts((list) => draftsForPaths(list, paths));
      return;
    }
    setDrafts([]);
    setCurrentPath(null);
    setPreviews({});
    setContents({});
    setContentsPath(null);
  }, [open, paths]);

  useEffect(() => {
    if (!open || paths.length === 0) return;
    let active = true;

    inspectImportSources([...paths])
      .then((infos) => {
        if (!active) return;
        const infoByPath = new Map(infos.map((info) => [info.sourcePath, info]));
        setDrafts((list) =>
          list.map((draft) => {
            const sourceInfo = infoByPath.get(draft.sourcePath);
            return sourceInfo
              ? { ...draft, sourceInfo, confirmed: sourceInfo.supported && draft.confirmed }
              : draft;
          }),
        );
      })
      // The store owns the visible error message.
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [open, paths, inspectImportSources]);

  // Only what decides the target; typing a name does not ask again.
  const targetKey = JSON.stringify(
    drafts
      .filter(isSupported)
      .map((draft) => [
        draft.sourcePath,
        draft.category,
        sourceKind(draft) === "zip" ? draft.archiveStrategy : null,
      ]),
  );
  useEffect(() => {
    let active = true;
    const targets = JSON.parse(targetKey) as [
      string,
      BatchDraft["category"],
      BatchDraft["archiveStrategy"] | null,
    ][];
    for (const [path, category, archiveStrategy] of targets) {
      previewManagedImportTarget(path, category, archiveStrategy)
        .then((preview) => {
          if (active) setPreviews((known) => ({ ...known, [path]: preview }));
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [previewManagedImportTarget, rootPath, targetKey]);

  const current =
    drafts.find((draft) => draft.sourcePath === currentPath) ?? drafts[0] ?? null;
  const ready = useMemo(() => drafts.filter(isSupported), [drafts]);
  const waiting = ready.filter((draft) => !draft.confirmed).length;

  const confirm = () => {
    if (!current || !isSupported(current)) return;
    const list = drafts.map((draft) =>
      draft === current ? { ...draft, confirmed: true } : draft,
    );
    setDrafts(list);
    const next = nextUnconfirmed(list, current.sourcePath);
    if (next) setCurrentPath(next.sourcePath);
  };
  const showNextUnconfirmed = () => {
    const next = nextUnconfirmed(drafts, current?.sourcePath ?? null);
    if (next) setCurrentPath(next.sourcePath);
  };

  const showContents = async (path: string) => {
    setContentsPath(path);
    if (contents[path]) return;
    try {
      const list = await store.listImportSourceContents(path);
      setContents((known) => ({ ...known, [path]: list }));
    } catch {
      setContentsPath((shown) => (shown === path ? null : shown));
    }
  };

  const fetchBooth = async ({ sourcePath, boothUrl }: BatchDraft) => {
    if (!boothUrl.trim()) return;

    change(sourcePath, { boothFetch: "loading" });
    try {
      const info = await fetchBoothProductInfo(boothUrl);
      if (!info) {
        change(sourcePath, { boothFetch: "failed" });
        return;
      }
      const applied = applyBoothProductInfo(info, models, tags);
      change(sourcePath, (draft) => ({
        displayName: draft.displayName.trim() ? draft.displayName : (info.title ?? ""),
        thumbnailUrl: info.thumbnailUrl ?? draft.thumbnailUrl,
        boothShopName: info.shopName ?? draft.boothShopName,
        boothShopUrl: info.shopUrl ?? draft.boothShopUrl,
        modelIds: mergeIds(draft.modelIds, applied.matchedModelIds),
        tagIds: mergeIds(draft.tagIds, applied.matchedTagIds),
        suggestedModels: mergeByName(
          draft.suggestedModels,
          applied.suggestedModels,
          (model) => model.name,
        ),
        suggestedTags: mergeByName(draft.suggestedTags, applied.suggestedTags, String),
        suggestedTagOrigins: mergeBoothTagOrigins(
          draft.suggestedTagOrigins,
          applied.suggestedTagOrigins,
        ),
        boothFetch: "idle",
      }));
    } catch {
      change(sourcePath, { boothFetch: "failed" });
    }
  };

  const addSuggestedModel = async (path: string, suggestion: SuggestedBoothModel) => {
    const names = [suggestion.name, suggestion.displayName, suggestion.label].filter(
      (name): name is string => Boolean(name),
    );
    const known = models.find((model) =>
      [model.name, model.display_name ?? ""].some(
        (own) => own && names.some((name) => sameText(own, name)),
      ),
    );
    const model =
      known ?? (await store.addModel(suggestion.name, suggestion.displayName ?? undefined));
    change(path, (draft) => ({
      modelIds: mergeIds(draft.modelIds, [model.id]),
      suggestedModels: draft.suggestedModels.filter(({ name }) => !sameText(name, suggestion.name)),
    }));
  };

  const addSuggestedTag = async (path: string, tagName: string) => {
    const tag =
      tags.find(({ name }) => sameText(name, tagName)) ??
      (await store.addTag(tagName, suggestedTagColor(tagName)));
    change(path, (draft) => ({
      tagIds: mergeIds(draft.tagIds, [tag.id]),
      suggestedTags: draft.suggestedTags.filter((name) => !sameText(name, tagName)),
      suggestedTagOrigins: Object.fromEntries(
        Object.entries(draft.suggestedTagOrigins).filter(([name]) => !sameText(name, tagName)),
      ),
    }));
  };

  return {
    models,
    tags,
    saving: store.saving,
    rootPath,
    drafts,
    current,
    previews,
    contents,
    contentsPath,
    readyCount: ready.length,
    waiting,
    overwriting: overwritingDrafts(drafts, previews),
    select: setCurrentPath,
    change,
    confirm,
    showNextUnconfirmed,
    applyToAll: () =>
      current &&
      setDrafts((list) => applyRulesToAll(list, current, sourceKind(current) === "zip")),
    showContents,
    hideContents: () => setContentsPath(null),
    fetchBooth,
    addSuggestedModel,
    addSuggestedTag,
    submit: () => store.managedImportBatch(ready.map(draftToInput)),
  };
}

export type BatchImport = ReturnType<typeof useBatchImport>;
