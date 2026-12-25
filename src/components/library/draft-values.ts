import { sameRelatedLinks, type RelatedLinkDraft } from "../../lib/asset-links.ts";
import { sameIds } from "../../lib/id-list.ts";
import type { Asset } from "@/types";

/** The fields of the form that edits an asset. */
export type AssetDraftValues = {
  displayName: string;
  filePath: string;
  boothUrl: string;
  boothShopName: string;
  boothShopUrl: string;
  thumbnailUrl: string;
  note: string;
  modelIds: number[];
  tagIds: number[];
  relatedLinks: RelatedLinkDraft[];
};

export const emptyAssetDraftValues: AssetDraftValues = {
  displayName: "",
  filePath: "",
  boothUrl: "",
  boothShopName: "",
  boothShopUrl: "",
  thumbnailUrl: "",
  note: "",
  modelIds: [],
  tagIds: [],
  relatedLinks: [],
};

export function toAssetDraftValues(asset: Asset): AssetDraftValues {
  return {
    displayName: asset.display_name || "",
    filePath: asset.file_path,
    boothUrl: asset.booth_url || "",
    boothShopName: asset.booth_shop_name || "",
    boothShopUrl: asset.booth_shop_url || "",
    thumbnailUrl: asset.thumbnail_url || "",
    note: asset.note || "",
    modelIds: asset.models.map((model) => model.id),
    tagIds: asset.tags.map((tag) => tag.id),
    relatedLinks: (asset.related_links ?? []).map(({ label, url }) => ({ label, url })),
  };
}

const fields = Object.keys(emptyAssetDraftValues) as (keyof AssetDraftValues)[];

function sameField(field: keyof AssetDraftValues, left: AssetDraftValues, right: AssetDraftValues) {
  if (field === "modelIds" || field === "tagIds") return sameIds(left[field], right[field]);
  if (field === "relatedLinks") return sameRelatedLinks(left[field], right[field]);
  return left[field] === right[field];
}

export const hasDraftChanges = (draft: AssetDraftValues, original: AssetDraftValues) =>
  fields.some((field) => !sameField(field, draft, original));

/** The asset was read again while it is being edited: only what was not touched follows. */
export const followAsset = (
  draft: AssetDraftValues,
  before: AssetDraftValues,
  after: AssetDraftValues,
) =>
  Object.fromEntries(
    fields.map((field) => [field, (sameField(field, draft, before) ? after : draft)[field]]),
  ) as AssetDraftValues;
