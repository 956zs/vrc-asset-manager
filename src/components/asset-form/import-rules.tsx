import { Notice } from "@/components/ui/notice";
import { SegmentedField } from "@/components/ui/segmented-field";
import { categoryOptions } from "@/lib/asset-filters";
import {
  archiveOptions,
  conflictOptions,
  operationOptions,
  targetText,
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
  rootPath: string | null;
  onChange: (change: Partial<ImportRules>) => void;
};

/** What an asset is and how its file gets into the library. */
export function ImportRulesFields({
  rules,
  isZip,
  preview,
  rootPath,
  onChange,
}: ImportRulesFieldsProps) {
  const target = targetText(preview, rootPath);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        <SegmentedField
          label="種類"
          value={rules.category}
          options={categoryOptions}
          onChange={(category) => onChange({ category })}
        />
        <SegmentedField
          label="原本的檔案"
          value={rules.operation}
          options={operationOptions}
          onChange={(operation) => onChange({ operation })}
        />
        {isZip && (
          <SegmentedField
            label="ZIP"
            value={rules.archiveStrategy}
            options={archiveOptions}
            onChange={(archiveStrategy) => onChange({ archiveStrategy })}
          />
        )}
      </div>
      {target && (
        <p className="text-sm text-dim select-text [overflow-wrap:anywhere]">
          {preview?.targetPath ? `會放在 ${target}` : target}
        </p>
      )}
      {preview?.conflict && (
        <div className="space-y-3">
          <Notice tone="warning">素材庫裡已經有同名的檔案</Notice>
          <SegmentedField
            label="怎麼處理"
            value={rules.conflictStrategy}
            options={conflictOptions}
            onChange={(conflictStrategy) => onChange({ conflictStrategy })}
          />
        </div>
      )}
    </div>
  );
}
