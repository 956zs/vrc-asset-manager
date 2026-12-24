import type {
  AssetCategory,
  AssetFilters,
  AssetSortOrder,
  AssetStatusFilter,
  Model,
  Tag,
} from "@/types";

export const categoryOptions: { value: AssetCategory; label: string }[] = [
  { value: "avatar", label: "素體" },
  { value: "accessory", label: "配件" },
  { value: "world", label: "世界" },
];

export const statusOptions: { value: AssetStatusFilter; label: string }[] = [
  { value: "missingFile", label: "檔案遺失" },
  { value: "missingThumbnail", label: "沒有圖片" },
  { value: "missingBoothUrl", label: "沒有 BOOTH 連結" },
  { value: "missingModels", label: "沒有相容模型" },
  { value: "missingTags", label: "沒有標籤" },
  { value: "missingRelatedLinks", label: "沒有相關連結" },
  { value: "missingNote", label: "沒有備註" },
];

export const sortOptions: { value: AssetSortOrder; label: string }[] = [
  { value: "updatedDesc", label: "最近更新" },
  { value: "createdDesc", label: "最近新增" },
  { value: "nameAsc", label: "名稱 A 到 Z" },
  { value: "nameDesc", label: "名稱 Z 到 A" },
];

export const emptyFilters: AssetFilters = {
  search: "",
  category: null,
  modelIds: [],
  tagIds: [],
  shopFilters: [],
  statusFilters: [],
  sortOrder: "updatedDesc",
};

export type ActiveFilter = { key: string; label: string; rest: AssetFilters };

type FilterNames = {
  models: readonly Pick<Model, "id" | "name" | "display_name">[];
  tags: readonly Pick<Tag, "id" | "name">[];
};

const labelOf = <T extends string>(options: { value: T; label: string }[], value: T) =>
  options.find((option) => option.value === value)?.label ?? value;

/** What the library is narrowed to, in words, each with the filters that stay when it is taken away. */
export function activeFilters(filters: AssetFilters, { models, tags }: FilterNames): ActiveFilter[] {
  const active: ActiveFilter[] = [];

  if (filters.search.trim()) {
    active.push({
      key: "search",
      label: `「${filters.search.trim()}」`,
      rest: { ...filters, search: "" },
    });
  }
  for (const id of filters.modelIds) {
    const model = models.find((item) => item.id === id);
    active.push({
      key: `model-${id}`,
      label: model?.display_name || model?.name || "模型",
      rest: { ...filters, modelIds: filters.modelIds.filter((item) => item !== id) },
    });
  }
  if (filters.category) {
    active.push({
      key: "category",
      label: labelOf(categoryOptions, filters.category),
      rest: { ...filters, category: null },
    });
  }
  for (const id of filters.tagIds) {
    active.push({
      key: `tag-${id}`,
      label: tags.find((item) => item.id === id)?.name ?? "標籤",
      rest: { ...filters, tagIds: filters.tagIds.filter((item) => item !== id) },
    });
  }
  for (const shop of filters.shopFilters) {
    active.push({
      key: `shop-${shop.name}-${shop.url ?? ""}`,
      label: shop.name,
      rest: { ...filters, shopFilters: filters.shopFilters.filter((item) => item !== shop) },
    });
  }
  for (const status of filters.statusFilters) {
    active.push({
      key: `status-${status}`,
      label: labelOf(statusOptions, status),
      rest: {
        ...filters,
        statusFilters: filters.statusFilters.filter((item) => item !== status),
      },
    });
  }

  return active;
}
