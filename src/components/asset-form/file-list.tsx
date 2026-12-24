import { formatFileSize } from "@/lib/import-options";
import type { SourceContentEntry } from "@/types";

type FileListProps = {
  entries: readonly SourceContentEntry[];
  totalCount: number;
  /** The program stopped reading before the end. */
  truncated?: boolean;
};

const isDirectory = (entry: SourceContentEntry) => entry.isDirectory || /[\\/]$/.test(entry.path);

/** What is inside a folder or a ZIP. */
export function FileList({ entries, totalCount, truncated = false }: FileListProps) {
  const hidden = Math.max(0, totalCount - entries.length);

  return (
    <>
      <ul className="space-y-1.5 text-sm select-text">
        {entries.map((entry) => (
          <li key={entry.path} className="flex gap-6">
            <span
              className={
                isDirectory(entry)
                  ? "min-w-0 flex-1 [overflow-wrap:anywhere] text-dim"
                  : "min-w-0 flex-1 [overflow-wrap:anywhere]"
              }
            >
              {entry.path}
            </span>
            <span className="shrink-0 text-dim">{formatFileSize(entry.sizeBytes)}</span>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <p className="mt-4 text-sm text-dim">還有 {hidden} 個</p>
      ) : (
        truncated && <p className="mt-4 text-sm text-dim">後面還有更多</p>
      )}
      {entries.length === 0 && <p className="text-sm text-dim">裡面沒有東西</p>}
    </>
  );
}
