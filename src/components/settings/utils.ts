import type { AssetHealthIssue, AssetHealthSummary, LibrarySettings } from "@/types";

export const releaseUrl = "https://github.com/956zs/vrc-asset-manager/releases";

export const toMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const isPrereleaseVersion = (version: string | null) =>
  Boolean(version && /-(alpha|beta|rc|dev|preview)/i.test(version));

const releaseJsonUnavailablePatterns = [
  "could not fetch a valid release json",
  "latest.json",
  "release not found",
  "not found",
  "404",
];

const isReleaseJsonUnavailable = (message: string) => {
  const normalized = message.toLowerCase();

  return releaseJsonUnavailablePatterns.some((pattern) => normalized.includes(pattern));
};

export const updateErrorText = (message: string, appVersion: string | null) => {
  if (!isReleaseJsonUnavailable(message)) return message;
  return isPrereleaseVersion(appVersion)
    ? "測試版不會自動收到更新，請到 GitHub 看看有沒有新版"
    : "現在查不到新版本，請稍後再試，或到 GitHub 看看";
};

export const formatPercent = (downloaded: number, total: number | null) => {
  if (!total || total <= 0) return null;
  return Math.min(100, Math.round((downloaded / total) * 100));
};

export const issueName = (issue: AssetHealthIssue) => issue.displayName || issue.name;

const issueLabels: Record<string, string> = {
  missing: "找不到",
  unreadable: "讀不到",
  emptyFile: "空的檔案",
  emptyDirectory: "空的資料夾",
  unsupported: "不支援",
};

export const issueLabel = (status: string) => issueLabels[status] ?? status;

export const healthText = ({ total, issues }: AssetHealthSummary) => {
  if (total === 0) return "素材庫還是空的";
  if (issues.length === 0) return `${total} 個素材的檔案都沒有問題`;
  return `${issues.length} 個素材的檔案有問題`;
};

export type FolderNames = Pick<LibrarySettings, "avatarFolder" | "accessoryFolder" | "worldFolder">;

const defaultFolderNames: FolderNames = {
  avatarFolder: "素體",
  accessoryFolder: "素體配件",
  worldFolder: "世界",
};

export const folderNames = (settings: LibrarySettings | null): FolderNames => {
  const { avatarFolder, accessoryFolder, worldFolder } = settings ?? defaultFolderNames;
  return { avatarFolder, accessoryFolder, worldFolder };
};

export const sameFolderNames = (left: FolderNames, right: FolderNames) =>
  left.avatarFolder === right.avatarFolder &&
  left.accessoryFolder === right.accessoryFolder &&
  left.worldFolder === right.worldFolder;
