import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  boothTagOriginText,
  type SuggestedBoothModel,
  type SuggestedBoothTagOrigins,
} from "@/lib/booth-product-info";

type BoothModelSuggestionsProps = {
  models: readonly SuggestedBoothModel[];
  onAdd: (model: SuggestedBoothModel) => void;
};

type BoothTagSuggestionsProps = {
  origins: SuggestedBoothTagOrigins;
  tags: readonly string[];
  onAdd: (tagName: string) => void;
};

function Suggestions({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div role="group" aria-label={title} className="min-w-0">
      <p className="mb-2 text-sm text-dim">{title}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function BoothModelSuggestions({ models, onAdd }: BoothModelSuggestionsProps) {
  if (models.length === 0) return null;

  return (
    <Suggestions title="BOOTH 上寫的模型，點了就加入">
      {models.map((model) => (
        <Button key={model.name} variant="quiet" size="sm" onClick={() => onAdd(model)}>
          <span className="truncate">{model.label}</span>
        </Button>
      ))}
    </Suggestions>
  );
}

export function BoothTagSuggestions({ origins, tags, onAdd }: BoothTagSuggestionsProps) {
  if (tags.length === 0) return null;

  return (
    <Suggestions title="BOOTH 上寫的標籤，點了就加入">
      {tags.map((tagName) => {
        const origin = boothTagOriginText(origins, tagName);

        return (
          <Button
            key={tagName}
            variant="quiet"
            size="sm"
            title={origin ?? undefined}
            onClick={() => onAdd(tagName)}
          >
            <span className="truncate">{tagName}</span>
            {origin && <span className="truncate font-medium text-dim">{origin}</span>}
          </Button>
        );
      })}
    </Suggestions>
  );
}
