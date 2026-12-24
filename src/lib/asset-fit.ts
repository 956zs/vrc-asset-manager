import type { Asset } from "@/types";

type AssetWithModels = Pick<Asset, "id" | "category" | "models">;

export type ModelFit = { modelId: number; label: string; count: number };

/** For every model of an avatar: how many accessories in the library are made for it. */
export function fittingAccessories(
  asset: AssetWithModels,
  assets: readonly AssetWithModels[],
): ModelFit[] {
  if (asset.category !== "avatar") {
    return [];
  }

  return asset.models
    .map((model) => ({
      modelId: model.id,
      label: model.display_name || model.name,
      count: assets.filter(
        (candidate) =>
          candidate.category === "accessory" &&
          candidate.models.some((fitting) => fitting.id === model.id),
      ).length,
    }))
    .filter((fit) => fit.count > 0);
}

/** The other assets in library order, beginning with the one after the current one. */
export function assetsAfter<T extends { id: number }>(assets: readonly T[], currentId: number): T[] {
  const index = assets.findIndex((asset) => asset.id === currentId);
  return index < 0
    ? [...assets]
    : [...assets.slice(index + 1), ...assets.slice(0, index)];
}
