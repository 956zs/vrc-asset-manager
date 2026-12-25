// Writes the notes of one version as plain text: node scripts/release-notes.mjs <version> [file]
import { writeFileSync } from "node:fs";
import { releaseNotesText } from "../src/data/release-notes-text.ts";

const [version = "", file] = process.argv.slice(2);
const notes = releaseNotesText(version);

if (!notes) {
  console.error(`[release-notes] src/data/release-notes.ts has no notes for ${version || "an empty version"}.`);
  process.exit(1);
}

if (file) writeFileSync(file, notes);
else console.log(notes);
