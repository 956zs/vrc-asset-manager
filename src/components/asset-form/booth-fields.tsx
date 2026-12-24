import { ArrowUpRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

type BoothFieldsProps = {
  boothUrl: string;
  shopName: string;
  shopUrl: string;
  fetching: boolean;
  onBoothUrlChange: (boothUrl: string) => void;
  onShopNameChange: (shopName: string) => void;
  onShopUrlChange: (shopUrl: string) => void;
  onFetch: () => void;
  onOpenBooth?: () => void;
  onOpenShop?: () => void;
};

/** Address and shop of the product. Fetching fills in the shop, the picture, models and tags. */
export function BoothFields(props: BoothFieldsProps) {
  const hasUrl = Boolean(props.boothUrl.trim());

  return (
    <div className="space-y-5">
      <FormField label="BOOTH 連結">
        <div className="flex gap-2">
          <Input
            value={props.boothUrl}
            aria-label="BOOTH 連結"
            placeholder="https://booth.pm/ja/items/"
            onChange={(event) => props.onBoothUrlChange(event.target.value)}
          />
          {props.onOpenBooth && (
            <IconButton
              label="開啟 BOOTH 連結"
              icon={<ArrowUpRight className="size-5" />}
              data-context-url={props.boothUrl.trim() || undefined}
              disabled={!hasUrl}
              onClick={props.onOpenBooth}
            />
          )}
          <Button
            variant="quiet"
            disabled={!hasUrl || props.fetching}
            onClick={props.onFetch}
          >
            {props.fetching && <Spinner />}
            {props.fetching ? "抓取中" : "抓取資訊"}
          </Button>
        </div>
      </FormField>
      <div className="grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <FormField label="店家">
          <Input
            value={props.shopName}
            onChange={(event) => props.onShopNameChange(event.target.value)}
          />
        </FormField>
        <FormField label="店家網址">
          <div className="flex gap-2">
            <Input
              value={props.shopUrl}
              aria-label="店家網址"
              placeholder="https://shop.booth.pm"
              onChange={(event) => props.onShopUrlChange(event.target.value)}
            />
            {props.onOpenShop && (
              <IconButton
                label="開啟店家"
                icon={<ArrowUpRight className="size-5" />}
                data-context-url={props.shopUrl.trim() || undefined}
                disabled={!props.shopUrl.trim()}
                onClick={props.onOpenShop}
              />
            )}
          </div>
        </FormField>
      </div>
    </div>
  );
}
