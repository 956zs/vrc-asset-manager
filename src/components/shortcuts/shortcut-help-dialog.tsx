import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ShortcutHelpDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const shortcutGroups: [keys: string, label: string][][] = [
  [
    ["Ctrl K", "快速搜尋"],
    ["Ctrl F", "找素材"],
    ["Ctrl 1", "素材庫"],
    ["Ctrl 2", "VCC"],
    ["Ctrl /", "快捷鍵"],
  ],
  [
    ["Ctrl N", "加入素材"],
    ["Ctrl Shift M", "新增模型"],
    ["Ctrl Shift T", "新增標籤"],
  ],
  [
    ["← →", "上一個、下一個素材"],
    ["Esc", "看全部素材"],
    ["Ctrl E", "編輯"],
    ["Ctrl O", "開啟資料夾"],
    ["Ctrl Shift F", "找相關素材"],
  ],
  [
    ["Ctrl S", "儲存編輯"],
    ["Esc", "取消編輯"],
  ],
];

export function ShortcutHelpDialog({ open, onOpenChange }: ShortcutHelpDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[540px]">
        <DialogHeader>
          <DialogTitle>快捷鍵</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-6">
          {shortcutGroups.map((group) => (
            <dl
              key={group[0][1]}
              className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-6 gap-y-2.5"
            >
              {group.map(([keys, label]) => (
                <div key={label} className="contents">
                  <dt className="font-semibold">{keys}</dt>
                  <dd className="text-dim">{label}</dd>
                </div>
              ))}
            </dl>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
