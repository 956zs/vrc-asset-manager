import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  ReleaseNote,
  ReleaseNoteInlineNode,
  ReleaseNoteSectionKey,
} from "@/data/release-notes";

type ReleaseNotesDialogProps = {
  notes: ReleaseNote[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAcknowledge: () => void;
};

const sections: { key: ReleaseNoteSectionKey; label: string }[] = [
  { key: "breakingChanges", label: "需要注意" },
  { key: "features", label: "新功能" },
  { key: "improvements", label: "改善" },
  { key: "fixes", label: "修正" },
];

function InlineText({ nodes }: { nodes: ReleaseNoteInlineNode[] }) {
  return nodes.map((node, index) =>
    node.type === "text" ? (
      <span key={index}>{node.text}</span>
    ) : (
      <strong key={index} className="font-semibold text-white">
        {node.text}
      </strong>
    ),
  );
}

function ReleaseNoteText({ note }: { note: ReleaseNote }) {
  return (
    <article>
      <h2 className="text-title font-semibold text-balance">{note.title}</h2>
      <p className="mt-2 text-dim">
        {note.version}，{note.date}
      </p>
      <p className="mt-4 text-white/80">
        <InlineText nodes={note.summaryNodes} />
      </p>
      {sections.map(({ key, label }) =>
        note[key].length > 0 ? (
          <section key={key} className="mt-7">
            <h3 className="font-semibold">{label}</h3>
            <ul className="mt-2 space-y-2 text-white/80">
              {note[key].map((item) => (
                <li key={item.key}>
                  <InlineText nodes={item.nodes} />
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </article>
  );
}

export function ReleaseNotesDialog({
  notes,
  open,
  onOpenChange,
  onAcknowledge,
}: ReleaseNotesDialogProps) {
  return (
    <Dialog open={open && notes.length > 0} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[720px]">
        <DialogHeader className="pb-2">
          <DialogTitle className="text-base font-medium text-dim">更新內容</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-12 pt-2 select-text">
          {notes.map((note) => (
            <ReleaseNoteText key={note.version} note={note} />
          ))}
        </DialogBody>
        <DialogFooter>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            下次再看
          </Button>
          <Button onClick={onAcknowledge}>知道了</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
