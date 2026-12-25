import type {
  ArchiveStrategy,
  ConflictStrategy,
  ImportOperation,
  ImportTargetPreview,
} from "@/types";

export const operationOptions: { value: ImportOperation; label: string }[] = [
  { value: "move", label: "搬進素材庫" },
  { value: "copy", label: "複製一份" },
];

/** What "move" and "copy" mean for a ZIP that is unpacked. */
export const unpackOptions: { value: ImportOperation; label: string }[] = [
  { value: "move", label: "解開後刪掉" },
  { value: "copy", label: "留著" },
];

export const archiveOptions: { value: ArchiveStrategy; label: string }[] = [
  { value: "keepArchive", label: "保留 ZIP" },
  { value: "extract", label: "解開" },
];

export const conflictOptions: { value: ConflictStrategy; label: string; tone?: "danger" }[] = [
  { value: "cancel", label: "不加入" },
  { value: "rename", label: "換個名字加入" },
  { value: "overwrite", label: "蓋掉舊的", tone: "danger" },
];

export const sourceName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() || path;

/** Where a file will end up, seen from the library's own folder; or why that is not known. */
export function targetText(preview: ImportTargetPreview | null | undefined, rootPath: string | null) {
  if (!preview) {
    return "";
  }
  if (!preview.targetPath) {
    return preview.message ?? "算不出目的地";
  }

  const root = rootPath?.replace(/[\\/]+$/, "") ?? "";
  const inside =
    root.length > 0 &&
    preview.targetPath.toLocaleLowerCase().startsWith(root.toLocaleLowerCase()) &&
    /[\\/]/.test(preview.targetPath[root.length] ?? "");
  return inside ? preview.targetPath.slice(root.length + 1) : preview.targetPath;
}

const sizeUnits = ["B", "KB", "MB", "GB", "TB"];

export function formatFileSize(bytes: number | null | undefined) {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
    return "";
  }
  if (bytes < 1) {
    return "0 B";
  }

  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), sizeUnits.length - 1);
  const value = bytes / 1024 ** unit;
  return `${value.toFixed(unit === 0 || value >= 10 ? 0 : 1)} ${sizeUnits[unit]}`;
}
