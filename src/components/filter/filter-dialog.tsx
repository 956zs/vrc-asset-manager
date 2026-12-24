import { useState, type ReactNode } from "react";

import { TagDot } from "@/components/asset-form/choice-field";
import { BoothShopBackfillProgressView } from "@/components/booth-shop-backfill-progress";
import { OrganizeList } from "@/components/filter/organize-list";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { WordToggle } from "@/components/ui/word-toggle";
import {
  activeFilters,
  categoryOptions,
  emptyFilters,
  sortOptions,
  statusOptions,
} from "@/lib/asset-filters";
import { useAssetStore } from "@/stores/asset-store";
import type { BoothShopFilter } from "@/types";

type FilterDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShowResults: () => void;
};

const shopKey = (shop: BoothShopFilter) => `${shop.name.trim()}|${shop.url?.trim() ?? ""}`;

function FilterRow({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-6">
      <h2 className="pt-1.5 text-base font-medium text-dim">{title}</h2>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2">{children}</div>
        {actions && <div className="mt-3 flex flex-wrap gap-6">{actions}</div>}
      </div>
    </section>
  );
}

function ModelRow() {
  const models = useAssetStore((state) => state.models);
  const selected = useAssetStore((state) => state.filters.modelIds);
  const toggle = useAssetStore((state) => state.toggleModelFilter);
  const reorder = useAssetStore((state) => state.reorderModels);
  const remove = useAssetStore((state) => state.deleteModel);
  const setAdding = useAssetStore((state) => state.setAddModelDialogOpen);
  const setEditing = useAssetStore((state) => state.setEditingModel);
  const [organizing, setOrganizing] = useState(false);
  const items = models.map((model) => ({
    id: model.id,
    label: model.display_name || model.name,
  }));

  return (
    <FilterRow
      title="模型"
      actions={
        <>
          <Button variant="word" onClick={() => setAdding(true)}>
            新增模型
          </Button>
          {items.length > 0 && (
            <Button
              variant="word"
              aria-pressed={organizing}
              onClick={() => setOrganizing(!organizing)}
            >
              {organizing ? "整理好了" : "整理模型"}
            </Button>
          )}
        </>
      }
    >
      {organizing && items.length > 0 ? (
        <OrganizeList
          kind="模型"
          items={items}
          onReorder={reorder}
          onEdit={(id) => {
            const model = models.find((current) => current.id === id);
            if (model) setEditing({ ...model });
          }}
          onDelete={remove}
        />
      ) : (
        items.map((item) => (
          <WordToggle
            key={item.id}
            selected={selected.includes(item.id)}
            onClick={() => toggle(item.id)}
          >
            {item.label}
          </WordToggle>
        ))
      )}
    </FilterRow>
  );
}

function TagRow() {
  const tags = useAssetStore((state) => state.tags);
  const selected = useAssetStore((state) => state.filters.tagIds);
  const toggle = useAssetStore((state) => state.toggleTagFilter);
  const reorder = useAssetStore((state) => state.reorderTags);
  const remove = useAssetStore((state) => state.deleteTag);
  const setAdding = useAssetStore((state) => state.setAddTagDialogOpen);
  const setEditing = useAssetStore((state) => state.setEditingTag);
  const [organizing, setOrganizing] = useState(false);

  return (
    <FilterRow
      title="標籤"
      actions={
        <>
          <Button variant="word" onClick={() => setAdding(true)}>
            新增標籤
          </Button>
          {tags.length > 0 && (
            <Button
              variant="word"
              aria-pressed={organizing}
              onClick={() => setOrganizing(!organizing)}
            >
              {organizing ? "整理好了" : "整理標籤"}
            </Button>
          )}
        </>
      }
    >
      {organizing && tags.length > 0 ? (
        <OrganizeList
          kind="標籤"
          items={tags.map((tag) => ({ id: tag.id, label: tag.name, color: tag.color }))}
          onReorder={reorder}
          onEdit={(id) => {
            const tag = tags.find((current) => current.id === id);
            if (tag) setEditing({ ...tag });
          }}
          onDelete={remove}
        />
      ) : (
        tags.map((tag) => (
          <WordToggle
            key={tag.id}
            selected={selected.includes(tag.id)}
            onClick={() => toggle(tag.id)}
          >
            <TagDot color={tag.color} />
            {tag.name}
          </WordToggle>
        ))
      )}
    </FilterRow>
  );
}

function ShopRow() {
  const shops = useAssetStore((state) => state.shopOptions);
  const selected = useAssetStore((state) => state.filters.shopFilters);
  const toggle = useAssetStore((state) => state.toggleShopFilter);
  const backfill = useAssetStore((state) => state.backfillBoothShopMetadata);
  const backfilling = useAssetStore((state) => state.boothShopBackfilling);
  const progress = useAssetStore((state) => state.boothShopBackfillProgress);
  const selectedKeys = new Set(selected.map(shopKey));

  return (
    <FilterRow
      title="店家"
      actions={
        backfilling ? (
          <BoothShopBackfillProgressView className="max-w-80 py-1" progress={progress} />
        ) : (
          <Button
            variant="word"
            title="從 BOOTH 連結找出還沒有店家的素材"
            onClick={() => void backfill().catch(() => undefined)}
          >
            補齊店家
          </Button>
        )
      }
    >
      {shops.map((shop) => {
        const on = selectedKeys.has(shopKey(shop));
        return (
          <WordToggle
            key={shop.key}
            selected={on}
            title={shop.url ?? undefined}
            onClick={() => toggle(shop)}
          >
            {shop.name}
            <span className={on ? "ml-2 font-medium" : "ml-2 font-medium text-dim"}>
              {shop.assetCount}
            </span>
          </WordToggle>
        );
      })}
    </FilterRow>
  );
}

/** Narrows the library. Every choice counts at once; the button says what is left. */
export function FilterDialog({ open, onOpenChange, onShowResults }: FilterDialogProps) {
  const filters = useAssetStore((state) => state.filters);
  const models = useAssetStore((state) => state.models);
  const tags = useAssetStore((state) => state.tags);
  const count = useAssetStore((state) => state.assets.length);
  const setCategory = useAssetStore((state) => state.setCategoryFilter);
  const setSortOrder = useAssetStore((state) => state.setAssetSortOrder);
  const toggleStatus = useAssetStore((state) => state.toggleStatusFilter);
  const setFilters = useAssetStore((state) => state.setFilters);
  const narrowed = activeFilters(filters, { models, tags }).length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent full>
        <DialogTitle className="sr-only">篩選</DialogTitle>
        <div className="min-h-0 flex-1 space-y-11 overflow-y-auto pt-24 pr-[calc(var(--edge)+72px)] pb-16 pl-(--edge)">
          <FilterRow title="種類">
            <WordToggle selected={filters.category === null} onClick={() => setCategory(null)}>
              全部
            </WordToggle>
            {categoryOptions.map((option) => (
              <WordToggle
                key={option.value}
                selected={filters.category === option.value}
                onClick={() => setCategory(option.value)}
              >
                {option.label}
              </WordToggle>
            ))}
          </FilterRow>
          <ModelRow />
          <TagRow />
          <ShopRow />
          <FilterRow title="缺什麼">
            {statusOptions.map((option) => (
              <WordToggle
                key={option.value}
                selected={filters.statusFilters.includes(option.value)}
                onClick={() => toggleStatus(option.value)}
              >
                {option.label}
              </WordToggle>
            ))}
          </FilterRow>
          <FilterRow title="排序">
            {sortOptions.map((option) => (
              <WordToggle
                key={option.value}
                selected={filters.sortOrder === option.value}
                onClick={() => setSortOrder(option.value)}
              >
                {option.label}
              </WordToggle>
            ))}
          </FilterRow>
        </div>
        <div className="flex shrink-0 items-center gap-6 px-(--edge) pt-4 pb-12">
          <Button disabled={count === 0} onClick={onShowResults}>
            {count === 0 ? "沒有符合的素材" : narrowed ? `看這 ${count} 個` : `看全部 ${count} 個`}
          </Button>
          {narrowed && (
            <Button
              variant="word"
              onClick={() => setFilters({ ...emptyFilters, sortOrder: filters.sortOrder })}
            >
              清除篩選
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
