import { getReleaseNotesForVersion, type ReleaseNoteInlineNode } from "./release-notes.ts";

const sections = [
  { key: "breakingChanges", label: "需要注意" },
  { key: "features", label: "新功能" },
  { key: "improvements", label: "改善" },
  { key: "fixes", label: "修正" },
] as const;

function plain(nodes: ReleaseNoteInlineNode[]) {
  return nodes.map((node) => node.text).join("");
}

/** The notes of one version for GitHub and for latest.json: both are read as plain text. */
export function releaseNotesText(version: string) {
  const note = getReleaseNotesForVersion(version);
  if (!note) return null;

  return [
    note.title,
    plain(note.summaryNodes),
    ...sections
      .filter(({ key }) => note[key].length > 0)
      .map(({ key, label }) => [label, ...note[key].map((item) => `- ${plain(item.nodes)}`)].join("\n")),
  ].join("\n\n");
}
