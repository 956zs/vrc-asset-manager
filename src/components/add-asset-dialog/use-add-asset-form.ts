import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  addEmptyRelatedLink,
  createEmptyRelatedLink,
  normalizeRelatedLinks,
  removeRelatedLink,
  type RelatedLinkDraft,
  updateRelatedLink,
} from "@/lib/asset-links";
import {
  applyBoothProductInfo,
  mergeBoothTagOrigins,
  mergeIds,
  withProductInfo,
  type SuggestedBoothTagOrigins,
  type SuggestedBoothModel,
} from "@/lib/booth-product-info";
import { toggleId } from "@/lib/id-list";
import { suggestedTagColor } from "@/lib/sensitive-content";
import { useProductFetch } from "@/lib/use-product-fetch";
import type {
  ArchiveStrategy,
  AssetCategory,
  ConflictStrategy,
  ImportOperation,
  ImportTargetPreview,
  ManagedImportBatchReport,
  ManagedImportItemInput,
  Model,
  Tag,
  ZipContentList,
} from "@/types";

type UseAddAssetFormInput = {
  addModel: (name: string, displayName?: string) => Promise<Model>;
  addTag: (name: string, color: string) => Promise<Tag>;
  listZipContents: (sourcePath: string) => Promise<ZipContentList>;
  managedImportBatch: (items: ManagedImportItemInput[]) => Promise<ManagedImportBatchReport>;
  models: Model[];
  previewManagedImportTarget: (
    sourcePath: string,
    category: AssetCategory,
    archiveStrategy?: ArchiveStrategy | null,
  ) => Promise<ImportTargetPreview>;
  tags: Tag[];
};

type AddAssetFormValues = {
  displayName: string;
  category: AssetCategory;
  operation: ImportOperation;
  archiveStrategy: ArchiveStrategy;
  conflictStrategy: ConflictStrategy;
  filePath: string;
  boothUrl: string;
  boothShopName: string;
  boothShopUrl: string;
  thumbnailUrl: string;
  note: string;
  selectedModelIds: number[];
  selectedTagIds: number[];
  relatedLinks: RelatedLinkDraft[];
};

type IdSetter = (value: number[] | ((current: number[]) => number[])) => void;
type LinkSetter = (
  value: RelatedLinkDraft[] | ((current: RelatedLinkDraft[]) => RelatedLinkDraft[]),
) => void;

type AddAssetFormSetters = {
  setDraftValues: Dispatch<SetStateAction<AddAssetFormValues>>;
  setDisplayName: (value: string) => void;
  setCategory: (value: AssetCategory) => void;
  setOperation: (value: ImportOperation) => void;
  setArchiveStrategy: (value: ArchiveStrategy) => void;
  setConflictStrategy: (value: ConflictStrategy) => void;
  setFilePath: (value: string) => void;
  setBoothUrl: (value: string) => void;
  setBoothShopName: (value: string) => void;
  setBoothShopUrl: (value: string) => void;
  setThumbnailUrl: (value: string) => void;
  setNote: (value: string) => void;
  setSelectedModelIds: IdSetter;
  setSelectedTagIds: IdSetter;
  setRelatedLinks: LinkSetter;
};

type AddAssetFormState = AddAssetFormValues & AddAssetFormSetters;

/** What is inside the ZIP at `path`; without contents and failure it is still being read. */
type ZipLook = {
  path: string;
  contents: ZipContentList | null;
  failure: string | null;
};

type AddAssetDerivedState = {
  selectedModelIdSet: Set<number>;
  selectedTagIdSet: Set<number>;
};

type AddAssetFormResultOptions = {
  addSuggestedModel: (model: SuggestedBoothModel) => Promise<void>;
  addSuggestedTag: (tagName: string) => Promise<void>;
  browseFile: () => Promise<void>;
  browseFolder: () => Promise<void>;
  canSubmit: boolean;
  derived: AddAssetDerivedState;
  draft: AddAssetFormState;
  fetchProductInfo: () => Promise<void>;
  isFetchingProductInfo: boolean;
  isProductFetchFailed: boolean;
  loadZipContents: () => Promise<void>;
  targetPreview: ImportTargetPreview | null;
  zipLook: ZipLook | null;
  relatedLinkActions: ReturnType<typeof createRelatedLinkActions>;
  reset: () => void;
  selectionActions: ReturnType<typeof createSelectionActions>;
  suggestedModels: SuggestedBoothModel[];
  suggestedTags: string[];
  suggestedTagOrigins: SuggestedBoothTagOrigins;
  submit: () => Promise<ManagedImportBatchReport | undefined>;
};

type SubmitActionOptions = {
  canSubmit: boolean;
  conflict: boolean;
  draft: AddAssetFormValues;
  managedImportBatch: UseAddAssetFormInput["managedImportBatch"];
  reset: () => void;
};

type SuggestedModelActionOptions = {
  addModel: (name: string, displayName?: string) => Promise<Model>;
  removeSuggestedModel: (model: SuggestedBoothModel) => void;
  setSelectedModelIds: AddAssetFormSetters["setSelectedModelIds"];
};

type SuggestedTagActionOptions = {
  addTag: (name: string, color: string) => Promise<Tag>;
  removeSuggestedTag: (tagName: string) => void;
  setSelectedTagIds: AddAssetFormSetters["setSelectedTagIds"];
};

const emptyAddAssetFormValues: AddAssetFormValues = {
  displayName: "",
  category: "accessory",
  operation: "move",
  archiveStrategy: "keepArchive",
  conflictStrategy: "cancel",
  filePath: "",
  boothUrl: "",
  boothShopName: "",
  boothShopUrl: "",
  thumbnailUrl: "",
  note: "",
  selectedModelIds: [],
  selectedTagIds: [],
  relatedLinks: [],
};

function toManagedImportInput(
  draft: AddAssetFormValues,
  conflict: boolean,
): ManagedImportItemInput {
  return {
    sourcePath: draft.filePath.trim(),
    category: draft.category,
    operation: draft.operation,
    archiveStrategy: isZipPath(draft.filePath) ? draft.archiveStrategy : null,
    conflictStrategy: conflict ? draft.conflictStrategy : "cancel",
    displayName: draft.displayName.trim() || null,
    boothUrl: draft.boothUrl.trim() || null,
    boothShopName: draft.boothShopName.trim() || null,
    boothShopUrl: draft.boothShopUrl.trim() || null,
    thumbnailUrl: draft.thumbnailUrl.trim() || null,
    note: draft.note.trim() || null,
    modelIds: draft.selectedModelIds,
    tagIds: draft.selectedTagIds,
    relatedLinks: normalizeRelatedLinks(draft.relatedLinks),
  };
}

const isZipPath = (path: string) => path.trim().toLocaleLowerCase().endsWith(".zip");

function useAddAssetFormState(): AddAssetFormState {
  const [draft, setDraftValues] = useState<AddAssetFormValues>(
    emptyAddAssetFormValues,
  );
  const setField = <TKey extends keyof AddAssetFormValues>(
    key: TKey,
    value: AddAssetFormValues[TKey],
  ) => setDraftValues((current) => ({ ...current, [key]: value }));
  const setIds = (
    key: "selectedModelIds" | "selectedTagIds",
    value: number[] | ((current: number[]) => number[]),
  ) =>
    setDraftValues((current) => ({
      ...current,
      [key]: typeof value === "function" ? value(current[key]) : value,
    }));
  const setRelatedLinks: LinkSetter = (value) =>
    setDraftValues((current) => ({
      ...current,
      relatedLinks:
        typeof value === "function" ? value(current.relatedLinks) : value,
    }));

  return {
    ...draft,
    setDraftValues,
    setDisplayName: (value) => setField("displayName", value),
    setCategory: (value) => setField("category", value),
    setOperation: (value) => setField("operation", value),
    setArchiveStrategy: (value) => setField("archiveStrategy", value),
    setConflictStrategy: (value) => setField("conflictStrategy", value),
    // What to do with a file of the same name was decided for the file before.
    setFilePath: (value) =>
      setDraftValues((current) => ({ ...current, filePath: value, conflictStrategy: "cancel" })),
    setBoothUrl: (value) => setField("boothUrl", value),
    setBoothShopName: (value) => setField("boothShopName", value),
    setBoothShopUrl: (value) => setField("boothShopUrl", value),
    setThumbnailUrl: (value) => setField("thumbnailUrl", value),
    setNote: (value) => setField("note", value),
    setSelectedModelIds: (value) => setIds("selectedModelIds", value),
    setSelectedTagIds: (value) => setIds("selectedTagIds", value),
    setRelatedLinks,
  };
}

function useAddAssetDerivedState(draft: AddAssetFormState): AddAssetDerivedState {
  const selectedModelIdSet = useMemo(
    () => new Set(draft.selectedModelIds),
    [draft.selectedModelIds],
  );
  const selectedTagIdSet = useMemo(
    () => new Set(draft.selectedTagIds),
    [draft.selectedTagIds],
  );

  return {
    selectedModelIdSet,
    selectedTagIdSet,
  };
}

function createSelectionActions(draft: AddAssetFormState) {
  return {
    toggleModel: (modelId: number) =>
      draft.setSelectedModelIds((current) => toggleId(current, modelId)),
    toggleTag: (tagId: number) =>
      draft.setSelectedTagIds((current) => toggleId(current, tagId)),
  };
}

function createRelatedLinkActions(setRelatedLinks: LinkSetter) {
  return {
    updateRelatedLink: (index: number, field: keyof RelatedLinkDraft, value: string) =>
      setRelatedLinks((current) =>
        updateRelatedLink({ links: current, index, field, value }),
      ),
    addRelatedLink: () => setRelatedLinks(addEmptyRelatedLink),
    createFirstRelatedLink: () => setRelatedLinks([createEmptyRelatedLink()]),
    removeRelatedLink: (index: number) =>
      setRelatedLinks((current) => removeRelatedLink(current, index)),
  };
}

function setSelectedPath(
  selected: string | string[] | null,
  setFilePath: (path: string) => void,
) {
  if (typeof selected === "string") {
    setFilePath(selected);
  }
}

async function browseAssetPath(
  directory: boolean,
  filePath: string,
  setFilePath: (path: string) => void,
) {
  const selected = await openDialog({
    title: directory ? "選擇素材資料夾" : "選擇素材檔案",
    multiple: false,
    directory,
    defaultPath: filePath.trim() || undefined,
  });
  setSelectedPath(selected, setFilePath);
}

function createSuggestedModelAction({
  addModel,
  removeSuggestedModel,
  setSelectedModelIds,
}: SuggestedModelActionOptions) {
  return async (model: SuggestedBoothModel) => {
    const created = await addModel(model.name, model.displayName ?? undefined);
    setSelectedModelIds((current) => mergeIds(current, [created.id]));
    removeSuggestedModel(model);
  };
}

function createSuggestedTagAction({
  addTag,
  removeSuggestedTag,
  setSelectedTagIds,
}: SuggestedTagActionOptions) {
  return async (tagName: string) => {
    const created = await addTag(tagName, suggestedTagColor(tagName));
    setSelectedTagIds((current) => mergeIds(current, [created.id]));
    removeSuggestedTag(tagName);
  };
}

function createSubmitAction({
  canSubmit,
  conflict,
  draft,
  managedImportBatch,
  reset,
}: SubmitActionOptions) {
  return async () => {
    if (!canSubmit) {
      return;
    }
    const report = await managedImportBatch([toManagedImportInput(draft, conflict)]);
    if (report.succeeded > 0) {
      reset();
    }
    return report;
  };
}

function createAddAssetFormResult({
  addSuggestedModel,
  addSuggestedTag,
  browseFile,
  browseFolder,
  canSubmit,
  derived,
  draft,
  fetchProductInfo,
  isFetchingProductInfo,
  isProductFetchFailed,
  loadZipContents,
  targetPreview,
  zipLook,
  relatedLinkActions,
  reset,
  selectionActions,
  suggestedModels,
  suggestedTags,
  suggestedTagOrigins,
  submit,
}: AddAssetFormResultOptions) {
  return {
    displayName: draft.displayName,
    category: draft.category,
    operation: draft.operation,
    archiveStrategy: draft.archiveStrategy,
    conflictStrategy: draft.conflictStrategy,
    filePath: draft.filePath,
    boothUrl: draft.boothUrl,
    boothShopName: draft.boothShopName,
    boothShopUrl: draft.boothShopUrl,
    thumbnailUrl: draft.thumbnailUrl,
    note: draft.note,
    selectedModelIds: draft.selectedModelIds,
    selectedTagIds: draft.selectedTagIds,
    relatedLinks: draft.relatedLinks,
    selectedModelIdSet: derived.selectedModelIdSet,
    selectedTagIdSet: derived.selectedTagIdSet,
    isFetchingProductInfo,
    isProductFetchFailed,
    targetPreview,
    zipLook,
    canSubmit,
    setDisplayName: draft.setDisplayName,
    setCategory: draft.setCategory,
    setOperation: draft.setOperation,
    setArchiveStrategy: draft.setArchiveStrategy,
    setConflictStrategy: draft.setConflictStrategy,
    setFilePath: draft.setFilePath,
    setBoothUrl: draft.setBoothUrl,
    setBoothShopName: draft.setBoothShopName,
    setBoothShopUrl: draft.setBoothShopUrl,
    setThumbnailUrl: draft.setThumbnailUrl,
    setNote: draft.setNote,
    setSelectedModelIds: draft.setSelectedModelIds,
    setSelectedTagIds: draft.setSelectedTagIds,
    reset,
    addSuggestedModel,
    addSuggestedTag,
    browseFile,
    browseFolder,
    fetchProductInfo,
    isZipPath: isZipPath(draft.filePath),
    loadZipContents,
    suggestedModels,
    suggestedTags,
    suggestedTagOrigins,
    submit,
    ...selectionActions,
    ...relatedLinkActions,
  };
}

export function useAddAssetForm({
  addModel,
  addTag,
  listZipContents,
  managedImportBatch,
  models,
  previewManagedImportTarget,
  tags,
}: UseAddAssetFormInput) {
  const product = useProductFetch();
  const [targetPreview, setTargetPreview] = useState<ImportTargetPreview | null>(null);
  /** The target that the preview on screen belongs to. */
  const [previewedKey, setPreviewedKey] = useState<string | null>(null);
  const [zipLook, setZipLook] = useState<ZipLook | null>(null);
  const [suggestedModels, setSuggestedModels] = useState<SuggestedBoothModel[]>([]);
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [suggestedTagOrigins, setSuggestedTagOrigins] =
    useState<SuggestedBoothTagOrigins>({});
  const draft = useAddAssetFormState();
  const derived = useAddAssetDerivedState(draft);
  const targetKey = [draft.category, draft.archiveStrategy, draft.filePath].join("|");
  const canSubmit =
    draft.filePath.trim().length > 0 &&
    previewedKey === targetKey &&
    product.state !== "loading";
  const reset = () => {
    product.forget();
    draft.setDraftValues(emptyAddAssetFormValues);
    setSuggestedModels([]);
    setSuggestedTags([]);
    setSuggestedTagOrigins({});
    setTargetPreview(null);
    setPreviewedKey(null);
    setZipLook(null);
  };
  useEffect(() => {
    let active = true;
    if (!draft.filePath.trim()) {
      setTargetPreview(null);
      return;
    }

    void previewManagedImportTarget(
      draft.filePath,
      draft.category,
      isZipPath(draft.filePath) ? draft.archiveStrategy : null,
    )
      .then((preview) => {
        if (active) setTargetPreview(preview);
      })
      .catch((error) => {
        if (!active) return;
        setTargetPreview({
          sourcePath: draft.filePath,
          targetPath: null,
          conflict: false,
          message: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        if (active) setPreviewedKey(targetKey);
      });

    return () => {
      active = false;
    };
  }, [
    draft.filePath,
    draft.category,
    draft.archiveStrategy,
    previewManagedImportTarget,
    targetKey,
  ]);
  const loadZipContents = async () => {
    const path = draft.filePath;
    if (!isZipPath(path)) {
      return;
    }
    const show = (look: Omit<ZipLook, "path">) =>
      setZipLook((current) => (current?.path === path ? { path, ...look } : current));
    setZipLook({ path, contents: null, failure: null });
    try {
      show({ contents: await listZipContents(path), failure: null });
    } catch (error) {
      show({ contents: null, failure: error instanceof Error ? error.message : String(error) });
    }
  };
  const selectionActions = createSelectionActions(draft);
  const relatedLinkActions = createRelatedLinkActions(draft.setRelatedLinks);
  const addSuggestedModels = (nextModels: SuggestedBoothModel[]) =>
    setSuggestedModels((current) => {
      const existing = new Set(
        current.map((model) => model.name.toLocaleLowerCase()),
      );
      const merged = [...current];
      for (const model of nextModels) {
        const key = model.name.toLocaleLowerCase();
        if (!existing.has(key)) {
          existing.add(key);
          merged.push(model);
        }
      }
      return merged;
    });
  const removeSuggestedModel = (model: SuggestedBoothModel) =>
    setSuggestedModels((current) =>
      current.filter(
        (suggested) =>
          suggested.name.toLocaleLowerCase() !== model.name.toLocaleLowerCase(),
      ),
    );
  const addSuggestedTags = (nextTags: string[]) =>
    setSuggestedTags((current) => {
      const existing = new Set(current.map((tag) => tag.toLocaleLowerCase()));
      const merged = [...current];
      for (const tag of nextTags) {
        const key = tag.toLocaleLowerCase();
        if (!existing.has(key)) {
          existing.add(key);
          merged.push(tag);
        }
      }
      return merged;
    });
  const addSuggestedTagOrigins = (nextOrigins: SuggestedBoothTagOrigins) =>
    setSuggestedTagOrigins((current) =>
      mergeBoothTagOrigins(current, nextOrigins),
    );
  const removeSuggestedTag = (tagName: string) =>
    {
      setSuggestedTags((current) =>
        current.filter(
          (tag) => tag.toLocaleLowerCase() !== tagName.toLocaleLowerCase(),
        ),
      );
      setSuggestedTagOrigins((current) => {
        const next = { ...current };
        delete next[tagName];
        return next;
      });
    };
  const fetchProductInfo = () =>
    product.fetchProduct(draft.boothUrl, (info) => {
      const applied = applyBoothProductInfo(info, models, tags);
      draft.setDraftValues((current) => ({
        ...withProductInfo(current, info),
        selectedModelIds: mergeIds(current.selectedModelIds, applied.matchedModelIds),
        selectedTagIds: mergeIds(current.selectedTagIds, applied.matchedTagIds),
      }));
      addSuggestedModels(applied.suggestedModels);
      addSuggestedTags(applied.suggestedTags);
      addSuggestedTagOrigins(applied.suggestedTagOrigins);
    });
  const addSuggestedModel = createSuggestedModelAction({
    addModel,
    removeSuggestedModel,
    setSelectedModelIds: draft.setSelectedModelIds,
  });
  const addSuggestedTag = createSuggestedTagAction({
    addTag,
    removeSuggestedTag,
    setSelectedTagIds: draft.setSelectedTagIds,
  });
  const browseFile = () => browseAssetPath(false, draft.filePath, draft.setFilePath);
  const browseFolder = () => browseAssetPath(true, draft.filePath, draft.setFilePath);
  const submit = createSubmitAction({
    canSubmit,
    conflict: Boolean(targetPreview?.conflict),
    draft,
    managedImportBatch,
    reset,
  });

  return createAddAssetFormResult({
    addSuggestedModel,
    addSuggestedTag,
    browseFile,
    browseFolder,
    canSubmit,
    derived,
    draft: {
      ...draft,
      setBoothUrl: (boothUrl) => {
        product.forget();
        draft.setBoothUrl(boothUrl);
      },
    },
    fetchProductInfo,
    isFetchingProductInfo: product.state === "loading",
    isProductFetchFailed: product.state === "failed",
    loadZipContents,
    targetPreview,
    zipLook: zipLook?.path === draft.filePath ? zipLook : null,
    relatedLinkActions,
    reset,
    selectionActions,
    suggestedModels,
    suggestedTags,
    suggestedTagOrigins,
    submit,
  });
}
