import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { emptyFilters } from "@/lib/asset-filters";
import { hasSensitiveAssetTags } from "@/lib/sensitive-content";
import { cn } from "@/lib/utils";
import { type AssetStore, useAssetStore } from "@/stores/asset-store";
import type { Asset, AssetFilters, Model, Tag as AssetTag } from "@/types";
import {
  filterCommandPaletteItems,
  groupCommandPaletteItems,
} from "./search";
import type { CommandPaletteGroup, CommandPaletteItem } from "./types";

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showAssets: () => void;
  showVcc: () => void;
};

type CommandPaletteSearchBarProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  loading: boolean;
  onQueryChange: (query: string) => void;
};

type CommandPaletteResultsProps = {
  groups: CommandPaletteGroup[];
  itemIndexById: ReadonlyMap<string, number>;
  activeIndex: number;
  onActivate: (index: number) => void;
  onRun: (item: CommandPaletteItem) => void;
};

type CommandPaletteGroupSectionProps = {
  group: CommandPaletteGroup;
  itemIndexById: ReadonlyMap<string, number>;
  activeIndex: number;
  onActivate: (index: number) => void;
  onRun: (item: CommandPaletteItem) => void;
};

type CommandPaletteRowProps = {
  item: CommandPaletteItem;
  itemIndex: number;
  active: boolean;
  onActivate: (index: number) => void;
  onRun: (item: CommandPaletteItem) => void;
};

type AssetItemOptions = {
  asset: Asset;
  showAssets: () => void;
  selectAsset: (assetId: number) => void;
  setFilters: (filters: AssetFilters) => void;
};

type AssetItemMetadata = {
  subtitle: string;
  keywords: string[];
};

type ModelItemOptions = {
  model: Model;
  assetCount: number;
  showAssets: () => void;
  setFilters: (filters: AssetFilters) => void;
};

type TagItemOptions = {
  tag: AssetTag;
  assetCount: number;
  showAssets: () => void;
  setFilters: (filters: AssetFilters) => void;
};

type BaseActionItemsOptions = {
  hasActiveFilters: boolean;
  selectedAssetId: number | null;
  showAssets: () => void;
  showVcc: () => void;
  requestAssetEdit: (assetId: number) => void;
  setFilters: (filters: AssetFilters) => void;
  setAddAssetDialogOpen: (open: boolean) => void;
  setAddModelDialogOpen: (open: boolean) => void;
  setAddTagDialogOpen: (open: boolean) => void;
};

type CommandPaletteAssetCounts = {
  modelAssetCounts: ReadonlyMap<number, number>;
  tagAssetCounts: ReadonlyMap<number, number>;
};

type CommandPaletteKeyboardOptions = {
  visibleItems: readonly CommandPaletteItem[];
  activeIndex: number;
  setActiveIndex: (index: number | ((current: number) => number)) => void;
  closePalette: () => void;
  runItem: (item: CommandPaletteItem) => void;
};

type VisibleCommandPaletteItemsOptions = {
  query: string;
  baseActionItems: readonly CommandPaletteItem[];
  assetItems: readonly CommandPaletteItem[];
  modelItems: readonly CommandPaletteItem[];
  tagItems: readonly CommandPaletteItem[];
  showAssets: () => void;
  setFilters: (filters: AssetFilters) => void;
};

type CommandPaletteLayoutProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  loadingAssets: boolean;
  visibleGroups: CommandPaletteGroup[];
  itemIndexById: ReadonlyMap<string, number>;
  activeIndex: number;
  onQueryChange: (query: string) => void;
  onActivate: (index: number) => void;
  onRun: (item: CommandPaletteItem) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
};

type CommandPaletteResultIndexes = {
  visibleGroups: CommandPaletteGroup[];
  itemIndexById: ReadonlyMap<string, number>;
};

type CommandPaletteItemSets = CommandPaletteResultIndexes & {
  visibleItems: CommandPaletteItem[];
};

type CommandPaletteItemSetsOptions = {
  store: AssetStore;
  allAssets: readonly Asset[];
  query: string;
  showAssets: () => void;
  showVcc: () => void;
};

type AssetCommandPaletteItemsOptions = {
  allAssets: readonly Asset[];
  showAssets: () => void;
  selectAsset: (assetId: number) => void;
  setFilters: (filters: AssetFilters) => void;
};

type ModelCommandPaletteItemsOptions = {
  models: readonly Model[];
  modelAssetCounts: ReadonlyMap<number, number>;
  showAssets: () => void;
  setFilters: (filters: AssetFilters) => void;
};

type TagCommandPaletteItemsOptions = {
  tags: readonly AssetTag[];
  tagAssetCounts: ReadonlyMap<number, number>;
  showAssets: () => void;
  setFilters: (filters: AssetFilters) => void;
};

const assetPreviewModelLimit = 2;
const assetPreviewTagLimit = 3;
const defaultVisibleAssetLimit = 8;
const searchVisibleItemLimit = 60;

const displayAssetName = (asset: Asset) => asset.display_name || asset.name;

const appendPreviewLabel = (joined: string, value: string) => {
  if (value.trim().length === 0) {
    return joined;
  }

  return joined ? `${joined} · ${value}` : value;
};

function createAssetItemMetadata(asset: Asset): AssetItemMetadata {
  const keywords = [
    asset.name,
    asset.display_name ?? "",
    asset.file_path,
    asset.booth_url ?? "",
    asset.booth_shop_name ?? "",
    asset.booth_shop_url ?? "",
    asset.note ?? "",
  ];
  let subtitle = "";
  let previewModelCount = 0;
  let previewTagCount = 0;

  for (const model of asset.models) {
    const label = model.display_name || model.name;

    keywords.push(label);

    if (previewModelCount < assetPreviewModelLimit) {
      subtitle = appendPreviewLabel(subtitle, label);
      previewModelCount += 1;
    }
  }

  for (const tag of asset.tags) {
    keywords.push(tag.name);

    if (previewTagCount < assetPreviewTagLimit) {
      subtitle = appendPreviewLabel(subtitle, tag.name);
      previewTagCount += 1;
    }
  }

  for (const link of asset.related_links ?? []) {
    keywords.push(link.label, link.url);
  }

  return { subtitle: subtitle || asset.file_path, keywords };
}

function createAssetItem({
  asset,
  showAssets,
  selectAsset,
  setFilters,
}: AssetItemOptions): CommandPaletteItem {
  const title = displayAssetName(asset);
  const metadata = createAssetItemMetadata(asset);

  return {
    id: `asset-${asset.id}`,
    kind: "asset",
    group: "素材",
    title,
    subtitle: metadata.subtitle,
    badge: asset.file_exists ? undefined : "檔案遺失",
    missing: !asset.file_exists,
    thumbnailUrl: asset.thumbnail_url,
    sensitive: hasSensitiveAssetTags(asset),
    keywords: metadata.keywords,
    leavesAsset: true,
    onSelect: () => {
      showAssets();
      selectAsset(asset.id);
      setFilters(emptyFilters);
    },
  };
}

function createModelItem({
  model,
  assetCount,
  showAssets,
  setFilters,
}: ModelItemOptions): CommandPaletteItem {
  return {
    id: `model-${model.id}`,
    kind: "model",
    group: "模型",
    title: model.display_name || model.name,
    badge: String(assetCount),
    keywords: [model.name, model.display_name ?? "", "model", "avatar", "模型", "素體"],
    leavesAsset: true,
    onSelect: () => {
      showAssets();
      setFilters({ ...emptyFilters, modelIds: [model.id] });
    },
  };
}

function createTagItem({
  tag,
  assetCount,
  showAssets,
  setFilters,
}: TagItemOptions): CommandPaletteItem {
  return {
    id: `tag-${tag.id}`,
    kind: "tag",
    group: "標籤",
    title: tag.name,
    badge: String(assetCount),
    accentColor: tag.color,
    keywords: [tag.name, "tag", "label", "標籤"],
    leavesAsset: true,
    onSelect: () => {
      showAssets();
      setFilters({ ...emptyFilters, tagIds: [tag.id] });
    },
  };
}

function createNavigationActionItems(
  showAssets: () => void,
  showVcc: () => void,
): CommandPaletteItem[] {
  return [
    {
      id: "action-assets",
      kind: "action",
      group: "操作",
      title: "素材庫",
      keywords: ["assets", "asset", "切換到素材庫"],
      onSelect: showAssets,
    },
    {
      id: "action-vcc",
      kind: "action",
      group: "操作",
      title: "VCC 專案",
      keywords: ["切換到 VCC", "vcc", "vpm", "package", "套件", "專案"],
      onSelect: showVcc,
    },
  ];
}

function createCreationActionItems(
  options: Pick<
    BaseActionItemsOptions,
    "showAssets" | "setAddAssetDialogOpen" | "setAddModelDialogOpen" | "setAddTagDialogOpen"
  >,
): CommandPaletteItem[] {
  const openDialog = (setter: (open: boolean) => void) => {
    options.showAssets();
    setter(true);
  };

  return [
    {
      id: "action-add-asset",
      kind: "action",
      group: "操作",
      title: "加入素材",
      keywords: ["new", "add", "create", "新增", "素材"],
      onSelect: () => openDialog(options.setAddAssetDialogOpen),
    },
    {
      id: "action-add-model",
      kind: "action",
      group: "操作",
      title: "新增模型",
      keywords: ["new", "add", "model", "avatar", "新增", "模型", "素體"],
      onSelect: () => openDialog(options.setAddModelDialogOpen),
    },
    {
      id: "action-add-tag",
      kind: "action",
      group: "操作",
      title: "新增標籤",
      keywords: ["new", "add", "tag", "新增", "標籤"],
      onSelect: () => openDialog(options.setAddTagDialogOpen),
    },
  ];
}

function createSelectedAssetActionItem({
  selectedAssetId,
  showAssets,
  requestAssetEdit,
}: Pick<
  BaseActionItemsOptions,
  "selectedAssetId" | "showAssets" | "requestAssetEdit"
>): CommandPaletteItem | null {
  if (selectedAssetId === null) {
    return null;
  }

  return {
    id: "action-edit-selected-asset",
    kind: "action",
    group: "操作",
    title: "編輯目前素材",
    keywords: ["edit", "modify", "編輯", "素材"],
    onSelect: () => {
      showAssets();
      requestAssetEdit(selectedAssetId);
    },
  };
}

function createClearFiltersActionItem({
  hasActiveFilters,
  showAssets,
  setFilters,
}: Pick<
  BaseActionItemsOptions,
  "hasActiveFilters" | "showAssets" | "setFilters"
>): CommandPaletteItem | null {
  if (!hasActiveFilters) {
    return null;
  }

  return {
    id: "action-clear-filters",
    kind: "action",
    group: "操作",
    title: "清除篩選",
    keywords: ["clear", "reset", "filter", "清除", "篩選"],
    leavesAsset: true,
    onSelect: () => {
      showAssets();
      setFilters(emptyFilters);
    },
  };
}

function compactItems(
  items: readonly (CommandPaletteItem | null)[],
): CommandPaletteItem[] {
  return items.filter((item): item is CommandPaletteItem => item !== null);
}

function useBaseActionItems(options: BaseActionItemsOptions) {
  return useMemo(
    () => [
      ...createNavigationActionItems(options.showAssets, options.showVcc),
      ...createCreationActionItems(options),
      ...compactItems([
        createSelectedAssetActionItem(options),
        createClearFiltersActionItem(options),
      ]),
    ],
    [
      options.hasActiveFilters,
      options.requestAssetEdit,
      options.selectedAssetId,
      options.setAddAssetDialogOpen,
      options.setAddModelDialogOpen,
      options.setAddTagDialogOpen,
      options.setFilters,
      options.showAssets,
      options.showVcc,
    ],
  );
}

function useCommandPaletteQuery(open: boolean) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);

    return () => window.clearTimeout(focusTimer);
  }, [open]);

  return { inputRef, query, setQuery };
}

function useCommandPaletteAssets(
  open: boolean,
  getAllAssets: () => Promise<Asset[]>,
) {
  const [allAssets, setAllAssets] = useState<Asset[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    setLoadingAssets(true);
    void getAllAssets()
      .then((assets) => !cancelled && setAllAssets(assets))
      .catch((error) => {
        console.warn(error);
        if (!cancelled) {
          setAllAssets([]);
        }
      })
      .finally(() => !cancelled && setLoadingAssets(false));

    return () => {
      cancelled = true;
    };
  }, [getAllAssets, open]);

  return { allAssets, loadingAssets };
}

const incrementCount = (counts: Map<number, number>, id: number) =>
  counts.set(id, (counts.get(id) ?? 0) + 1);

function countCommandPaletteAssets(
  assets: readonly Asset[],
): CommandPaletteAssetCounts {
  const modelAssetCounts = new Map<number, number>();
  const tagAssetCounts = new Map<number, number>();

  for (const asset of assets) {
    for (const model of asset.models) {
      incrementCount(modelAssetCounts, model.id);
    }
    for (const tag of asset.tags) {
      incrementCount(tagAssetCounts, tag.id);
    }
  }

  return { modelAssetCounts, tagAssetCounts };
}

function useCommandPaletteAssetCounts(
  assets: readonly Asset[],
): CommandPaletteAssetCounts {
  return useMemo(() => countCommandPaletteAssets(assets), [assets]);
}

function hasCommandPaletteActiveFilters(filters: AssetFilters) {
  return (
    filters.search.trim().length > 0 ||
    filters.category !== null ||
    filters.modelIds.length > 0 ||
    filters.tagIds.length > 0 ||
    filters.shopFilters.length > 0 ||
    filters.statusFilters.length > 0
  );
}

function useAssetCommandPaletteItems({
  allAssets,
  showAssets,
  selectAsset,
  setFilters,
}: AssetCommandPaletteItemsOptions) {
  return useMemo(
    () =>
      allAssets.map((asset) =>
        createAssetItem({ asset, showAssets, selectAsset, setFilters }),
      ),
    [allAssets, selectAsset, setFilters, showAssets],
  );
}

function useModelCommandPaletteItems({
  models,
  modelAssetCounts,
  showAssets,
  setFilters,
}: ModelCommandPaletteItemsOptions) {
  return useMemo(
    () =>
      models.map((model) =>
        createModelItem({
          model,
          assetCount: modelAssetCounts.get(model.id) ?? 0,
          showAssets,
          setFilters,
        }),
      ),
    [modelAssetCounts, models, setFilters, showAssets],
  );
}

function useTagCommandPaletteItems({
  tags,
  tagAssetCounts,
  showAssets,
  setFilters,
}: TagCommandPaletteItemsOptions) {
  return useMemo(
    () =>
      tags.map((tag) =>
        createTagItem({
          tag,
          assetCount: tagAssetCounts.get(tag.id) ?? 0,
          showAssets,
          setFilters,
        }),
      ),
    [setFilters, showAssets, tagAssetCounts, tags],
  );
}

function indexCommandPaletteItems(
  visibleItems: readonly CommandPaletteItem[],
): ReadonlyMap<string, number> {
  const itemIndexById = new Map<string, number>();
  visibleItems.forEach((item, index) => itemIndexById.set(item.id, index));
  return itemIndexById;
}

function useCommandPaletteResultIndexes(
  visibleItems: readonly CommandPaletteItem[],
): CommandPaletteResultIndexes {
  return {
    visibleGroups: useMemo(() => groupCommandPaletteItems(visibleItems), [visibleItems]),
    itemIndexById: useMemo(() => indexCommandPaletteItems(visibleItems), [visibleItems]),
  };
}

function useCommandPaletteItemSets({
  store,
  allAssets,
  query,
  showAssets,
  showVcc,
}: CommandPaletteItemSetsOptions): CommandPaletteItemSets {
  const { modelAssetCounts, tagAssetCounts } = useCommandPaletteAssetCounts(allAssets);
  const { selectAsset, setFilters: replaceFilters } = store;
  // The order of the library is no filter; what is opened from here leaves it alone.
  const setFilters = useCallback(
    (filters: AssetFilters) =>
      replaceFilters({ ...filters, sortOrder: useAssetStore.getState().filters.sortOrder }),
    [replaceFilters],
  );
  const showResults = useCallback(
    (filters: AssetFilters) => {
      selectAsset(null);
      setFilters(filters);
    },
    [selectAsset, setFilters],
  );
  const baseActionItems = useBaseActionItems({
    hasActiveFilters: hasCommandPaletteActiveFilters(store.filters),
    requestAssetEdit: store.requestAssetEdit,
    selectedAssetId: store.selectedAssetId,
    setAddAssetDialogOpen: store.setAddAssetDialogOpen,
    setAddModelDialogOpen: store.setAddModelDialogOpen,
    setAddTagDialogOpen: store.setAddTagDialogOpen,
    setFilters: showResults,
    showAssets,
    showVcc,
  });
  const assetItems = useAssetCommandPaletteItems({
    allAssets,
    showAssets,
    selectAsset,
    setFilters,
  });
  const modelItems = useModelCommandPaletteItems({
    models: store.models,
    modelAssetCounts,
    showAssets,
    setFilters: showResults,
  });
  const tagItems = useTagCommandPaletteItems({
    tags: store.tags,
    tagAssetCounts,
    showAssets,
    setFilters: showResults,
  });
  const visibleItems = useVisibleCommandPaletteItems({
    query,
    baseActionItems,
    assetItems,
    modelItems,
    tagItems,
    showAssets,
    setFilters: showResults,
  });
  return { visibleItems, ...useCommandPaletteResultIndexes(visibleItems) };
}

function createSearchActionItem(
  cleanedQuery: string,
  showAssets: () => void,
  setFilters: (filters: AssetFilters) => void,
): CommandPaletteItem {
  return {
    id: "action-search-query",
    kind: "action",
    group: "搜尋",
    title: `搜尋「${cleanedQuery}」`,
    keywords: [cleanedQuery, "search", "find", "搜尋"],
    leavesAsset: true,
    onSelect: () => {
      showAssets();
      setFilters({ ...emptyFilters, search: cleanedQuery });
    },
  };
}

function appendCommandPaletteItems(
  target: CommandPaletteItem[],
  items: readonly CommandPaletteItem[],
  limit = items.length,
) {
  for (let index = 0; index < items.length && index < limit; index += 1) {
    target.push(items[index]);
  }
}

function createDefaultVisibleItems(
  baseActionItems: readonly CommandPaletteItem[],
  assetItems: readonly CommandPaletteItem[],
) {
  const visibleItems: CommandPaletteItem[] = [];
  appendCommandPaletteItems(visibleItems, baseActionItems);
  appendCommandPaletteItems(visibleItems, assetItems, defaultVisibleAssetLimit);
  return visibleItems;
}

function createSearchableItems({
  cleanedQuery,
  baseActionItems,
  assetItems,
  modelItems,
  tagItems,
  showAssets,
  setFilters,
}: Omit<VisibleCommandPaletteItemsOptions, "query"> & { cleanedQuery: string }) {
  const searchableItems = [
    createSearchActionItem(cleanedQuery, showAssets, setFilters),
  ];
  appendCommandPaletteItems(searchableItems, baseActionItems);
  appendCommandPaletteItems(searchableItems, assetItems);
  appendCommandPaletteItems(searchableItems, modelItems);
  appendCommandPaletteItems(searchableItems, tagItems);
  return searchableItems;
}

function useVisibleCommandPaletteItems({
  query,
  baseActionItems,
  assetItems,
  modelItems,
  tagItems,
  showAssets,
  setFilters,
}: VisibleCommandPaletteItemsOptions) {
  return useMemo(() => {
    const cleanedQuery = query.trim();

    if (!cleanedQuery) {
      return createDefaultVisibleItems(baseActionItems, assetItems);
    }

    return filterCommandPaletteItems(
      createSearchableItems({
        cleanedQuery,
        baseActionItems,
        assetItems,
        modelItems,
        tagItems,
        showAssets,
        setFilters,
      }),
      cleanedQuery,
      searchVisibleItemLimit,
    );
  }, [assetItems, baseActionItems, modelItems, query, setFilters, showAssets, tagItems]);
}

function useCommandPaletteActiveIndex(
  open: boolean,
  query: string,
  visibleItemCount: number,
) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (visibleItemCount === 0 && activeIndex !== 0) {
      setActiveIndex(0);
      return;
    }

    if (activeIndex >= visibleItemCount) {
      setActiveIndex(Math.max(visibleItemCount - 1, 0));
    }
  }, [activeIndex, visibleItemCount]);

  return { activeIndex, setActiveIndex };
}

function useScrollActiveCommandPaletteItem(open: boolean, activeIndex: number) {
  useEffect(() => {
    if (!open) {
      return;
    }

    const activeElement = document.querySelector<HTMLElement>(
      "[data-command-palette-item][data-active='true']",
    );
    activeElement?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);
}

function createCommandPaletteKeyDownHandler({
  visibleItems,
  activeIndex,
  setActiveIndex,
  closePalette,
  runItem,
}: CommandPaletteKeyboardOptions) {
  return (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;

    if (modifier && key === "k") {
      event.preventDefault();
      closePalette();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) =>
        visibleItems.length === 0 ? 0 : (current + 1) % visibleItems.length,
      );
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        visibleItems.length === 0
          ? 0
          : (current - 1 + visibleItems.length) % visibleItems.length,
      );
      return;
    }

    if (event.key === "Enter" && visibleItems[activeIndex]) {
      event.preventDefault();
      runItem(visibleItems[activeIndex]);
    }
  };
}

function CommandPaletteSearchBar({
  inputRef,
  query,
  loading,
  onQueryChange,
}: CommandPaletteSearchBarProps) {
  return (
    <div className="flex shrink-0 items-center gap-4 px-7 pt-6 pb-4">
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded="true"
        aria-controls="command-palette-results"
        value={query}
        aria-label="快速搜尋"
        placeholder="素材、模型、標籤或操作"
        autoComplete="off"
        spellCheck={false}
        className="h-12 min-w-0 flex-1 bg-transparent text-title font-semibold outline-none placeholder:text-dim"
        onChange={(event) => onQueryChange(event.target.value)}
      />
      {loading && <Spinner className="shrink-0 text-dim" />}
    </div>
  );
}

function CommandPaletteItemMark({ item }: { item: CommandPaletteItem }) {
  if (item.kind === "asset") {
    return (
      <span
        data-sensitive-preview={item.sensitive && item.thumbnailUrl ? "" : undefined}
        className="relative size-12 shrink-0 overflow-hidden bg-black"
      >
        {item.thumbnailUrl && (
          <img
            src={item.thumbnailUrl}
            alt=""
            className={cn("size-full object-cover", item.sensitive && "sensitive-thumbnail-media")}
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        )}
      </span>
    );
  }

  return item.accentColor ? (
    <span
      aria-hidden="true"
      className="size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: item.accentColor }}
    />
  ) : null;
}

function CommandPaletteRow({
  item,
  itemIndex,
  active,
  onActivate,
  onRun,
}: CommandPaletteRowProps) {
  return (
    <button
      type="button"
      role="option"
      tabIndex={-1}
      aria-selected={active}
      data-command-palette-item=""
      data-active={active ? "true" : undefined}
      className={cn(
        "flex min-h-12 w-full items-center gap-4 rounded-2xl text-left",
        item.kind === "asset" ? "py-2 pr-4 pl-3" : "px-4 py-2",
        active && "bg-field-hover",
      )}
      onMouseMove={() => itemIndex >= 0 && !active && onActivate(itemIndex)}
      onClick={() => onRun(item)}
    >
      <CommandPaletteItemMark item={item} />
      <span className="mr-auto min-w-0 truncate font-semibold">{item.title}</span>
      {item.badge && (
        <span className={cn("shrink-0 text-sm", item.missing ? "text-danger" : "text-dim")}>
          {item.badge}
        </span>
      )}
    </button>
  );
}

function CommandPaletteGroupSection({
  group,
  itemIndexById,
  activeIndex,
  onActivate,
  onRun,
}: CommandPaletteGroupSectionProps) {
  return (
    <section aria-label={group.title}>
      <h3 className="px-4 pt-4 pb-1 text-sm text-dim">{group.title}</h3>
      {group.items.map((item) => {
        const itemIndex = itemIndexById.get(item.id) ?? -1;
        return (
          <CommandPaletteRow
            key={item.id}
            item={item}
            itemIndex={itemIndex}
            active={itemIndex === activeIndex}
            onActivate={onActivate}
            onRun={onRun}
          />
        );
      })}
    </section>
  );
}

function CommandPaletteResults({
  groups,
  itemIndexById,
  activeIndex,
  onActivate,
  onRun,
}: CommandPaletteResultsProps) {
  return (
    <div
      id="command-palette-results"
      role="listbox"
      aria-label="結果"
      className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"
    >
      {groups.length > 0 ? (
        groups.map((group) => (
          <CommandPaletteGroupSection
            key={group.title}
            group={group}
            itemIndexById={itemIndexById}
            activeIndex={activeIndex}
            onActivate={onActivate}
            onRun={onRun}
          />
        ))
      ) : (
        <p className="px-4 py-6 text-dim">找不到</p>
      )}
    </div>
  );
}

function CommandPaletteLayout({
  open,
  onOpenChange,
  inputRef,
  query,
  loadingAssets,
  visibleGroups,
  itemIndexById,
  activeIndex,
  onQueryChange,
  onActivate,
  onRun,
  onKeyDown,
}: CommandPaletteLayoutProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12vh] h-[min(640px,76vh)] max-w-[720px] translate-y-0 overflow-hidden"
        onKeyDown={onKeyDown}
      >
        <DialogTitle className="sr-only">快速搜尋</DialogTitle>
        <CommandPaletteSearchBar
          inputRef={inputRef}
          query={query}
          loading={loadingAssets}
          onQueryChange={onQueryChange}
        />
        <CommandPaletteResults
          groups={visibleGroups}
          itemIndexById={itemIndexById}
          activeIndex={activeIndex}
          onActivate={onActivate}
          onRun={onRun}
        />
      </DialogContent>
    </Dialog>
  );
}

function useCommandPaletteController({
  open,
  onOpenChange,
  showAssets,
  showVcc,
}: CommandPaletteProps): CommandPaletteLayoutProps {
  const store = useAssetStore();
  const closePalette = () => onOpenChange(false);
  const { inputRef, query, setQuery } = useCommandPaletteQuery(open);
  const { allAssets, loadingAssets } = useCommandPaletteAssets(open, store.getAllAssets);
  const { visibleItems, visibleGroups, itemIndexById } =
    useCommandPaletteItemSets({ store, allAssets, query, showAssets, showVcc });
  const { activeIndex, setActiveIndex } =
    useCommandPaletteActiveIndex(open, query, visibleItems.length);

  useScrollActiveCommandPaletteItem(open, activeIndex);

  const runItem = (item: CommandPaletteItem) => {
    closePalette();
    const run = () => void Promise.resolve(item.onSelect()).catch(console.warn);
    if (item.leavesAsset && item.id !== `asset-${store.selectedAssetId}`) store.leaveEdit(run);
    else run();
  };
  const handleKeyDown = createCommandPaletteKeyDownHandler({
    visibleItems,
    activeIndex,
    setActiveIndex,
    closePalette,
    runItem,
  });

  return {
    open,
    onOpenChange,
    inputRef,
    query,
    loadingAssets,
    visibleGroups,
    itemIndexById,
    activeIndex,
    onQueryChange: setQuery,
    onActivate: setActiveIndex,
    onRun: runItem,
    onKeyDown: handleKeyDown,
  };
}

export function CommandPalette(props: CommandPaletteProps) {
  return <CommandPaletteLayout {...useCommandPaletteController(props)} />;
}
