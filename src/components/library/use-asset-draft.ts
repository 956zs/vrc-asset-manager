import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  emptyAssetDraftValues,
  followAsset,
  hasDraftChanges,
  toAssetDraftValues,
  type AssetDraftValues,
} from "@/components/library/draft-values";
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
import type { Asset, Model, Tag, UpdateAssetInput } from "@/types";

type UseAssetDetailDraftInput = {
  addModel: (name: string, displayName?: string) => Promise<Model>;
  addTag: (name: string, color: string) => Promise<Tag>;
  asset: Asset | null;
  models: Model[];
  saving: boolean;
  tags: Tag[];
  editingAssetRequestId: number | null;
  updateAsset: (id: number, updates: UpdateAssetInput) => Promise<void>;
  clearAssetEditRequest: () => void;
};

type AssetDetailDraftSetters = {
  setDraftValues: Dispatch<SetStateAction<AssetDraftValues>>;
  setEditedDisplayName: (value: string) => void;
  setEditedFilePath: (value: string) => void;
  setEditedBoothUrl: (value: string) => void;
  setEditedBoothShopName: (value: string) => void;
  setEditedBoothShopUrl: (value: string) => void;
  setEditedThumbnailUrl: (value: string) => void;
  setEditedNote: (value: string) => void;
  setEditedModelIds: (value: number[] | ((current: number[]) => number[])) => void;
  setEditedTagIds: (value: number[] | ((current: number[]) => number[])) => void;
  setEditedRelatedLinks: (
    value: RelatedLinkDraft[] | ((current: RelatedLinkDraft[]) => RelatedLinkDraft[]),
  ) => void;
};

type AssetDetailDraftState = AssetDraftValues & AssetDetailDraftSetters;

type DraftResetEffectsOptions = {
  asset: Asset | null;
  editingAssetRequestId: number | null;
  resetDraft: (asset?: Asset | null) => void;
  setDraftValues: AssetDetailDraftSetters["setDraftValues"];
  setIsEditingAsset: (editing: boolean) => void;
  clearAssetEditRequest: () => void;
};

type DraftShortcutOptions = {
  asset: Asset | null;
  hasChanges: boolean;
  isEditingAsset: boolean;
  resetDraft: (asset?: Asset | null) => void;
  saveDraft: () => Promise<void>;
  saving: boolean;
  setIsEditingAsset: (editing: boolean) => void;
};

type DraftEditingActionOptions = Pick<
  AssetDetailDraftSetters,
  "setEditedModelIds" | "setEditedTagIds" | "setEditedFilePath"
> & {
  resetDraft: (asset?: Asset | null) => void;
  setIsEditingAsset: (editing: boolean) => void;
};

type DraftSaveOptions = {
  asset: Asset | null;
  draftValues: AssetDraftValues;
  updateAsset: (id: number, updates: UpdateAssetInput) => Promise<void>;
  setIsEditingAsset: (editing: boolean) => void;
};

type AssetDraftDerivedState = {
  draftValues: AssetDraftValues;
  editedModelIdSet: Set<number>;
  editedTagIdSet: Set<number>;
  originalDraftValues: AssetDraftValues;
};

type AssetDraftLifecycleOptions = Pick<
  UseAssetDetailDraftInput,
  "asset" | "saving" | "editingAssetRequestId" | "updateAsset" | "clearAssetEditRequest"
> & {
  draft: AssetDetailDraftState;
  draftValues: AssetDraftValues;
  hasChanges: boolean;
  isEditingAsset: boolean;
  setIsEditingAsset: (editing: boolean) => void;
};

type AssetDraftResultOptions = {
  addSuggestedModel: (model: SuggestedBoothModel) => Promise<void>;
  addSuggestedTag: (tagName: string) => Promise<void>;
  draft: AssetDetailDraftState;
  derived: AssetDraftDerivedState;
  editingActions: ReturnType<typeof createDraftEditingActions>;
  fetchProductInfo: () => Promise<void>;
  hasChanges: boolean;
  isEditingAsset: boolean;
  isFetchingProductInfo: boolean;
  isProductFetchFailed: boolean;
  relatedLinkActions: ReturnType<typeof createRelatedLinkActions>;
  saveDraft: () => Promise<void>;
  suggestedModels: SuggestedBoothModel[];
  suggestedTags: string[];
  suggestedTagOrigins: SuggestedBoothTagOrigins;
};

type SuggestedModelActionOptions = {
  addModel: (name: string, displayName?: string) => Promise<Model>;
  removeSuggestedModel: (model: SuggestedBoothModel) => void;
  setModelIds: AssetDetailDraftSetters["setEditedModelIds"];
};

type SuggestedTagActionOptions = {
  addTag: (name: string, color: string) => Promise<Tag>;
  removeSuggestedTag: (tagName: string) => void;
  setTagIds: AssetDetailDraftSetters["setEditedTagIds"];
};

function toAssetUpdateInput(draft: AssetDraftValues): UpdateAssetInput {
  return {
    display_name: draft.displayName || null,
    file_path: draft.filePath,
    booth_url: draft.boothUrl || null,
    booth_shop_name: draft.boothShopName || null,
    booth_shop_url: draft.boothShopUrl || null,
    thumbnail_url: draft.thumbnailUrl || null,
    note: draft.note || null,
    model_ids: draft.modelIds,
    tag_ids: draft.tagIds,
    related_links: normalizeRelatedLinks(draft.relatedLinks),
  };
}

function dialogBlocksAssetDetailShortcut() {
  return Boolean(
    document.querySelector(
      "[data-slot='dialog-content'], [data-slot='alert-dialog-content']",
    ),
  );
}

function useAssetDraftState(): AssetDetailDraftState {
  const [draft, setDraftValues] = useState<AssetDraftValues>(
    emptyAssetDraftValues,
  );
  const setField = <TKey extends keyof AssetDraftValues>(
    key: TKey,
    value: AssetDraftValues[TKey],
  ) => setDraftValues((current) => ({ ...current, [key]: value }));
  const updateIds = (
    key: "modelIds" | "tagIds",
    value: number[] | ((current: number[]) => number[]),
  ) =>
    setDraftValues((current) => ({
      ...current,
      [key]: typeof value === "function" ? value(current[key]) : value,
    }));
  const updateRelatedLinks = (
    value: RelatedLinkDraft[] | ((current: RelatedLinkDraft[]) => RelatedLinkDraft[]),
  ) =>
    setDraftValues((current) => ({
      ...current,
      relatedLinks:
        typeof value === "function" ? value(current.relatedLinks) : value,
    }));

  return {
    ...draft,
    setDraftValues,
    setEditedDisplayName: (value) => setField("displayName", value),
    setEditedFilePath: (value) => setField("filePath", value),
    setEditedBoothUrl: (value) => setField("boothUrl", value),
    setEditedBoothShopName: (value) => setField("boothShopName", value),
    setEditedBoothShopUrl: (value) => setField("boothShopUrl", value),
    setEditedThumbnailUrl: (value) => setField("thumbnailUrl", value),
    setEditedNote: (value) => setField("note", value),
    setEditedModelIds: (value) => updateIds("modelIds", value),
    setEditedTagIds: (value) => updateIds("tagIds", value),
    setEditedRelatedLinks: updateRelatedLinks,
  };
}

function useDraftResetEffects({
  asset,
  editingAssetRequestId,
  resetDraft,
  setDraftValues,
  setIsEditingAsset,
  clearAssetEditRequest,
}: DraftResetEffectsOptions) {
  const shown = useRef<Asset | null>(null);

  useEffect(() => {
    const before = shown.current;
    shown.current = asset;
    if (asset && before?.id === asset.id) {
      setDraftValues((draft) =>
        followAsset(draft, toAssetDraftValues(before), toAssetDraftValues(asset)),
      );
      return;
    }
    resetDraft(asset);
    setIsEditingAsset(false);
  }, [asset, resetDraft, setDraftValues, setIsEditingAsset]);

  useEffect(() => {
    if (!asset || editingAssetRequestId !== asset.id) {
      return;
    }

    resetDraft(asset);
    setIsEditingAsset(true);
    clearAssetEditRequest();
  }, [asset, editingAssetRequestId, clearAssetEditRequest, resetDraft, setIsEditingAsset]);
}

function handleAssetDraftShortcut(
  event: KeyboardEvent,
  options: Omit<DraftShortcutOptions, "isEditingAsset">,
) {
  // A menu or a question that Escape has just closed is gone by now.
  if (event.defaultPrevented || event.repeat || dialogBlocksAssetDetailShortcut()) {
    return;
  }

  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;

  if (modifier && key === "s") {
    event.preventDefault();
    if (options.hasChanges && !options.saving) {
      void options.saveDraft().catch(console.warn);
    }
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    options.resetDraft(options.asset);
    options.setIsEditingAsset(false);
  }
}

function useAssetDetailDraftShortcuts({
  asset,
  hasChanges,
  isEditingAsset,
  resetDraft,
  saveDraft,
  saving,
  setIsEditingAsset,
}: DraftShortcutOptions) {
  useEffect(() => {
    if (!asset || !isEditingAsset) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      handleAssetDraftShortcut(event, {
        asset,
        hasChanges,
        resetDraft,
        saveDraft,
        saving,
        setIsEditingAsset,
      });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [asset, hasChanges, isEditingAsset, resetDraft, saveDraft, saving, setIsEditingAsset]);
}

function useAssetDraftReset(
  asset: Asset | null,
  setDraftValues: AssetDetailDraftSetters["setDraftValues"],
) {
  return useCallback(
    (current: Asset | null = asset) => {
      if (!current) {
        return;
      }
      setDraftValues(toAssetDraftValues(current));
    },
    [asset, setDraftValues],
  );
}

function useSaveAssetDraft({
  asset,
  draftValues,
  updateAsset,
  setIsEditingAsset,
}: DraftSaveOptions) {
  return useCallback(async () => {
    if (!asset) {
      return;
    }
    await updateAsset(asset.id, toAssetUpdateInput(draftValues));
    setIsEditingAsset(false);
  }, [asset, draftValues, updateAsset, setIsEditingAsset]);
}

function createDraftEditingActions({
  resetDraft,
  setIsEditingAsset,
  setEditedModelIds,
  setEditedTagIds,
  setEditedFilePath,
}: DraftEditingActionOptions) {
  return {
    startEditing: () => {
      resetDraft();
      setIsEditingAsset(true);
    },
    cancelEditing: () => {
      resetDraft();
      setIsEditingAsset(false);
    },
    toggleModel: (modelId: number) =>
      setEditedModelIds((current) => toggleId(current, modelId)),
    toggleTag: (tagId: number) =>
      setEditedTagIds((current) => toggleId(current, tagId)),
    setSelectedPath: (selected: string | string[] | null) => {
      if (typeof selected === "string") setEditedFilePath(selected);
    },
  };
}

function createRelatedLinkActions(
  setEditedRelatedLinks: AssetDetailDraftSetters["setEditedRelatedLinks"],
) {
  return {
    updateRelatedLink: (index: number, field: keyof RelatedLinkDraft, value: string) =>
      setEditedRelatedLinks((current) =>
        updateRelatedLink({ links: current, index, field, value }),
      ),
    addRelatedLink: () => setEditedRelatedLinks(addEmptyRelatedLink),
    createFirstRelatedLink: () => setEditedRelatedLinks([createEmptyRelatedLink()]),
    removeRelatedLink: (index: number) =>
      setEditedRelatedLinks((current) => removeRelatedLink(current, index)),
  };
}

function createSuggestedModelAction({
  addModel,
  removeSuggestedModel,
  setModelIds,
}: SuggestedModelActionOptions) {
  return async (model: SuggestedBoothModel) => {
    const created = await addModel(model.name, model.displayName ?? undefined);
    setModelIds((current) => mergeIds(current, [created.id]));
    removeSuggestedModel(model);
  };
}

function createSuggestedTagAction({
  addTag,
  removeSuggestedTag,
  setTagIds,
}: SuggestedTagActionOptions) {
  return async (tagName: string) => {
    const created = await addTag(tagName, suggestedTagColor(tagName));
    setTagIds((current) => mergeIds(current, [created.id]));
    removeSuggestedTag(tagName);
  };
}

function useAssetDraftDerivedState(
  asset: Asset | null,
  draft: AssetDetailDraftState,
): AssetDraftDerivedState {
  const editedModelIdSet = useMemo(() => new Set(draft.modelIds), [draft.modelIds]);
  const editedTagIdSet = useMemo(() => new Set(draft.tagIds), [draft.tagIds]);
  const originalDraftValues = useMemo(
    () => (asset ? toAssetDraftValues(asset) : emptyAssetDraftValues),
    [asset],
  );
  const draftValues = useMemo(
    () => ({
      displayName: draft.displayName,
      filePath: draft.filePath,
      boothUrl: draft.boothUrl,
      boothShopName: draft.boothShopName,
      boothShopUrl: draft.boothShopUrl,
      thumbnailUrl: draft.thumbnailUrl,
      note: draft.note,
      modelIds: draft.modelIds,
      tagIds: draft.tagIds,
      relatedLinks: draft.relatedLinks,
    }),
    [
      draft.displayName,
      draft.filePath,
      draft.boothUrl,
      draft.boothShopName,
      draft.boothShopUrl,
      draft.thumbnailUrl,
      draft.note,
      draft.modelIds,
      draft.tagIds,
      draft.relatedLinks,
    ],
  );

  return { draftValues, editedModelIdSet, editedTagIdSet, originalDraftValues };
}

function useAssetDraftLifecycle({
  asset,
  saving,
  editingAssetRequestId,
  updateAsset,
  clearAssetEditRequest,
  draft,
  draftValues,
  hasChanges,
  isEditingAsset,
  setIsEditingAsset,
}: AssetDraftLifecycleOptions) {
  const resetDraft = useAssetDraftReset(asset, draft.setDraftValues);
  const saveDraft = useSaveAssetDraft({
    asset,
    draftValues,
    updateAsset,
    setIsEditingAsset,
  });

  useDraftResetEffects({
    asset,
    editingAssetRequestId,
    resetDraft,
    setDraftValues: draft.setDraftValues,
    setIsEditingAsset,
    clearAssetEditRequest,
  });
  useAssetDetailDraftShortcuts({
    asset,
    hasChanges,
    isEditingAsset,
    resetDraft,
    saveDraft,
    saving,
    setIsEditingAsset,
  });

  return { resetDraft, saveDraft };
}

function createAssetDetailDraftResult({
  addSuggestedModel,
  addSuggestedTag,
  draft,
  derived,
  editingActions,
  fetchProductInfo,
  hasChanges,
  isEditingAsset,
  isFetchingProductInfo,
  isProductFetchFailed,
  relatedLinkActions,
  saveDraft,
  suggestedModels,
  suggestedTags,
  suggestedTagOrigins,
}: AssetDraftResultOptions) {
  return {
    isEditingAsset,
    editedDisplayName: draft.displayName,
    editedFilePath: draft.filePath,
    editedBoothUrl: draft.boothUrl,
    editedBoothShopName: draft.boothShopName,
    editedBoothShopUrl: draft.boothShopUrl,
    editedThumbnailUrl: draft.thumbnailUrl,
    editedNote: draft.note,
    editedModelIds: draft.modelIds,
    editedTagIds: draft.tagIds,
    editedRelatedLinks: draft.relatedLinks,
    editedModelIdSet: derived.editedModelIdSet,
    editedTagIdSet: derived.editedTagIdSet,
    hasChanges,
    isFetchingProductInfo,
    isProductFetchFailed,
    setEditedDisplayName: draft.setEditedDisplayName,
    setEditedFilePath: draft.setEditedFilePath,
    setEditedBoothUrl: draft.setEditedBoothUrl,
    setEditedBoothShopName: draft.setEditedBoothShopName,
    setEditedBoothShopUrl: draft.setEditedBoothShopUrl,
    setEditedThumbnailUrl: draft.setEditedThumbnailUrl,
    setEditedNote: draft.setEditedNote,
    setEditedModelIds: draft.setEditedModelIds,
    setEditedTagIds: draft.setEditedTagIds,
    saveDraft,
    addSuggestedModel,
    addSuggestedTag,
    fetchProductInfo,
    suggestedModels,
    suggestedTags,
    suggestedTagOrigins,
    ...editingActions,
    ...relatedLinkActions,
  };
}

export function useAssetDraft({
  addModel,
  addTag,
  asset,
  models,
  saving,
  tags,
  editingAssetRequestId,
  updateAsset,
  clearAssetEditRequest,
}: UseAssetDetailDraftInput) {
  const [isEditingAsset, setIsEditingAsset] = useState(false);
  const product = useProductFetch();
  const { forget: forgetProduct } = product;
  const [suggestedModels, setSuggestedModels] = useState<SuggestedBoothModel[]>([]);
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);
  const [suggestedTagOrigins, setSuggestedTagOrigins] =
    useState<SuggestedBoothTagOrigins>({});
  const draft = useAssetDraftState();
  const derived = useAssetDraftDerivedState(asset, draft);
  const hasChanges =
    asset !== null &&
    isEditingAsset &&
    hasDraftChanges(derived.draftValues, derived.originalDraftValues);

  useEffect(() => {
    setSuggestedModels([]);
    setSuggestedTags([]);
    setSuggestedTagOrigins({});
  }, [asset?.id]);
  useEffect(() => forgetProduct, [asset?.id, forgetProduct, isEditingAsset]);

  const { resetDraft, saveDraft } = useAssetDraftLifecycle({
    asset,
    saving,
    editingAssetRequestId,
    updateAsset,
    clearAssetEditRequest,
    draft,
    draftValues: derived.draftValues,
    hasChanges,
    isEditingAsset,
    setIsEditingAsset,
  });
  const editingActions = createDraftEditingActions({
    resetDraft,
    setIsEditingAsset,
    setEditedModelIds: draft.setEditedModelIds,
    setEditedTagIds: draft.setEditedTagIds,
    setEditedFilePath: draft.setEditedFilePath,
  });
  const relatedLinkActions = createRelatedLinkActions(draft.setEditedRelatedLinks);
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
        modelIds: mergeIds(current.modelIds, applied.matchedModelIds),
        tagIds: mergeIds(current.tagIds, applied.matchedTagIds),
      }));
      addSuggestedModels(applied.suggestedModels);
      addSuggestedTags(applied.suggestedTags);
      addSuggestedTagOrigins(applied.suggestedTagOrigins);
    });
  const addSuggestedModel = createSuggestedModelAction({
    addModel,
    removeSuggestedModel,
    setModelIds: draft.setEditedModelIds,
  });
  const addSuggestedTag = createSuggestedTagAction({
    addTag,
    removeSuggestedTag,
    setTagIds: draft.setEditedTagIds,
  });

  return createAssetDetailDraftResult({
    addSuggestedModel,
    addSuggestedTag,
    draft: {
      ...draft,
      setEditedBoothUrl: (boothUrl) => {
        forgetProduct();
        draft.setEditedBoothUrl(boothUrl);
      },
    },
    derived,
    editingActions,
    fetchProductInfo,
    hasChanges,
    isEditingAsset,
    isFetchingProductInfo: product.state === "loading",
    isProductFetchFailed: product.state === "failed",
    saveDraft,
    relatedLinkActions,
    suggestedModels,
    suggestedTags,
    suggestedTagOrigins,
  });
}
