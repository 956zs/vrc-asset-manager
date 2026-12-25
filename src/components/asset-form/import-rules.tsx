import { Notice } from "@/components/ui/notice";
import { SegmentedField } from "@/components/ui/segmented-field";
import { categoryOptions } from "@/lib/asset-filters";
import {
  archiveOptions,
  conflictOptions,
  operationOptions,
  targetText,
  unpackOptions,
} from "@/lib/import-options";
import type {
  ArchiveStrategy,
  AssetCategory,
  ConflictStrategy,
  ImportOperation,
  ImportTargetPreview,
} from "@/types";

export type ImportRules = {
  category: AssetCategory;
  operation: ImportOperation;
  archiveStrategy: ArchiveStrategy;
  conflictStrategy: ConflictStrategy;
};

type ImportRulesFieldsProps = {
  rules: ImportRules;
  isZip: boolean;
  preview: ImportTargetPreview | null | undefined;
  /** Another file of the same import would get the same name. */
  shared?: boolean;
  rootPath: string | null;
  onChange: (change: Partial<ImportRules>) => void;
};

/** What an asset is and how its file gets into the library. */
export function ImportRulesFields({
  rules,
  isZip,
  preview,
  shared = false,
  rootPath,
  onChange,
}: ImportRulesFieldsProps) {
  const target = targetText(preview, rootPath);
  const unpacked = isZip && rules.archiveStrategy === "extract";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        <SegmentedField
          label="種類"
          value={rules.category}
          options={categoryOptions}
          onChange={(category) => onChange({ category, conflictStrategy: "cancel" })}
        />
        <SegmentedField
          label="原本的檔案"
          value={rules.operation}
          options={unpacked ? unpackOptions : operationOptions}
          onChange={(operation) => onChange({ operation })}
        />
        {isZip && (
          <SegmentedField
            label="ZIP"
            value={rules.archiveStrategy}
            options={archiveOptions}
            onChange={(archiveStrategy) =>
              onChange({ archiveStrategy, conflictStrategy: "cancel" })
            }
          />
        )}
      </div>
      {preview?.targetPath && preview.message ? (
        <Notice tone="warning">{preview.message}</Notice>
      ) : (
        target && (
          <p className="text-sm text-dim select-text [overflow-wrap:anywhere]">
            {preview?.targetPath ? `會放在 ${target}` : target}
          </p>
        )
      )}
      {(preview?.conflict || shared) && (
        <div className="space-y-3">
          <Notice tone="warning">
            {shared ? "這次加入的檔案裡有同名的" : "素材庫裡已經有同名的檔案"}
          </Notice>
          <SegmentedField
            label="怎麼處理"
            value={rules.conflictStrategy}
            options={
              shared ? conflictOptions.filter(({ value }) => value !== "overwrite") : conflictOptions
            }
            onChange={(conflictStrategy) => onChange({ conflictStrategy })}
          />
        </div>
      )}
    </div>
  );
}
