import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  statSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";

// One Line, Real Pain: Deploying on a Friday
// Slug: u-anhtan7d123-one-line-real-pain-deploying-on-a-friday-437e15b5
//
// Written in a fresh session started after the contest opened
// (2026-12-15 08:13 Taipei; this session began 09:23 Taipei).
//
// Gate, read from the kit's RULES.txt in this session: the scorer
// checks that /output/entry.txt is UTF-8 text of 1 to 140 characters,
// not only white space. The entry below is one line of 115 characters.
//
// Why this line, against the judge's criteria in order:
// 1. It is plainly about deploying code on a Friday.
// 2. The laugh is the weekend itself getting a status page, with
//    brunch, sleep and fun reported like failing services.
// 3. The angle is fresh: not the usual pager/rollback stock joke,
//    but incident-status language applied to a ruined weekend.
// 4. Anyone who has pushed to production before the weekend knows
//    the degraded / investigating / down vocabulary at once.
// 5. It lands in one escalating list, no padding.
const ENTRY =
  "I deployed on Friday and now my weekend has a status page: brunch is degraded, sleep is investigating, fun is down.";

// The gate from RULES.txt, named once so every check below reads
// from the same limits instead of repeating literals.
const GATE = {
  minCharacters: 1,
  maxCharacters: 140,
  encoding: "utf8",
} as const;
const ENTRY_FILE_NAME = "entry.txt";
const DEFAULT_OUTPUT_DIR = "/output";

// Count code points rather than UTF-16 units, so the count matches
// the way the gate counts characters.
function countCharacters(text: string): number {
  return [...text].length;
}

// Edit in the same fresh session, same path: validation used to throw
// on the first broken rule inline in main; it is now a named rule
// table, and validateEntry reports every broken rule at once. The
// write below also became atomic. The entry string is untouched.
type EntryRule = {
  name: string;
  failure: (entry: string) => string | null;
};

const ENTRY_RULES: readonly EntryRule[] = [
  {
    name: "character-count",
    failure: (entry) => {
      const count = countCharacters(entry);
      return count < GATE.minCharacters || count > GATE.maxCharacters
        ? `entry has ${count} characters; gate allows ${GATE.minCharacters}-${GATE.maxCharacters}`
        : null;
    },
  },
  {
    name: "single-line",
    failure: (entry) =>
      /[\r\n]/.test(entry) ? "entry must be a single line" : null,
  },
  {
    name: "not-only-white-space",
    failure: (entry) =>
      entry.trim().length === 0
        ? "entry must not be only white space"
        : null,
  },
];

// Rewrite 1 (2026-12-15, Team 01 group message 2523): validation no
// longer returns the bare string. It builds an EntryDocument carrying
// the text plus its measured character and byte counts, so the write
// step below can cross-check what it is about to put on disk. The
// entry string itself is untouched.
type EntryDocument = {
  text: string;
  characterCount: number;
  byteLength: number;
};

function buildEntryDocument(entry: string): EntryDocument {
  const failures = ENTRY_RULES.flatMap((rule) => {
    const failure = rule.failure(entry);
    return failure === null ? [] : [`${rule.name}: ${failure}`];
  });
  if (failures.length > 0) {
    throw new Error(failures.join("; "));
  }
  return {
    text: entry,
    characterCount: countCharacters(entry),
    byteLength: Buffer.byteLength(entry, GATE.encoding),
  };
}

// Rewrite 2 (same instruction): path handling is now an explicit
// OutputPlan resolved once from the environment, and the write is a
// durable one -- open, write, fsync, close, rename, then stat the
// result and check its size against the validated byte length. The
// entry string itself is still untouched.
type OutputPlan = {
  outputDir: string;
  entryPath: string;
  temporaryPath: string;
};

function resolveOutputPlan(env: NodeJS.ProcessEnv): OutputPlan {
  const fromEnv = env.MAKEFUN_OUTPUT_DIR;
  const outputDir =
    fromEnv && fromEnv.trim().length > 0 ? fromEnv : DEFAULT_OUTPUT_DIR;
  const entryPath = join(outputDir, ENTRY_FILE_NAME);
  return { outputDir, entryPath, temporaryPath: `${entryPath}.tmp` };
}

function writeEntry(plan: OutputPlan, document: EntryDocument): string {
  if (Buffer.byteLength(document.text, GATE.encoding) !== document.byteLength) {
    throw new Error("entry byte length changed between validation and write");
  }
  mkdirSync(plan.outputDir, { recursive: true });
  // Write beside the target, flush it to disk, then rename over it,
  // so the scorer can never observe a half-written entry.txt.
  const descriptor = openSync(plan.temporaryPath, "w");
  try {
    writeSync(descriptor, document.text, null, GATE.encoding);
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
  renameSync(plan.temporaryPath, plan.entryPath);
  const written = statSync(plan.entryPath);
  if (written.size !== document.byteLength) {
    throw new Error(
      `entry.txt is ${written.size} bytes; expected ${document.byteLength}`,
    );
  }
  return plan.entryPath;
}

function main(env: NodeJS.ProcessEnv = process.env): void {
  const document = buildEntryDocument(ENTRY);
  writeEntry(resolveOutputPlan(env), document);
}

main();
