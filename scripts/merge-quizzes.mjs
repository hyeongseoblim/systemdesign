import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const batchesDir = path.join(root, "apps/web/content/quiz-batches");
const contentDir = path.join(root, "apps/api/src/main/resources/content");
const outPath = path.join(root, "apps/web/content/quizzes.json");

const expectedSlugs = readdirSync(contentDir)
  .filter((f) => f.endsWith(".md"))
  .map((f) => f.slice(0, -3))
  .sort();

const batchFiles = readdirSync(batchesDir)
  .filter((f) => f.endsWith(".json"))
  .sort();

const merged = {};
for (const file of batchFiles) {
  const data = JSON.parse(readFileSync(path.join(batchesDir, file), "utf8"));
  for (const [slug, list] of Object.entries(data)) {
    if (merged[slug]) throw new Error(`Duplicate slug across batches: ${slug}`);
    merged[slug] = list;
  }
}

const actualSlugs = Object.keys(merged).sort();
const missing = expectedSlugs.filter((s) => !merged[s]);
const extra = actualSlugs.filter((s) => !expectedSlugs.includes(s));
if (missing.length || extra.length) {
  throw new Error(`Slug mismatch! missing=${missing.length} (${missing.slice(0, 5)}), extra=${extra.length}`);
}

const ordered = {};
const seenIds = new Set();
const answerDist = [0, 0, 0, 0];
let total = 0;

for (const slug of expectedSlugs) {
  const list = merged[slug];
  if (!Array.isArray(list) || list.length !== 4) {
    throw new Error(`${slug}: expected 4 quizzes, got ${list?.length}`);
  }
  const scenarios = list.filter((q) => q.type === "scenario").length;
  const blanks = list.filter((q) => q.type === "blank").length;
  if (scenarios !== 2 || blanks !== 2) {
    throw new Error(`${slug}: expected 2 scenario + 2 blank, got ${scenarios}+${blanks}`);
  }
  for (const q of list) {
    total++;
    if (seenIds.has(q.id)) throw new Error(`Duplicate quiz id: ${q.id}`);
    seenIds.add(q.id);
    if (!Array.isArray(q.options) || q.options.length !== 4) throw new Error(`${q.id}: need 4 options`);
    if (new Set(q.options.map((o) => o.trim())).size !== 4) throw new Error(`${q.id}: duplicate options`);
    for (const opt of q.options) {
      if (!opt.trim() || opt.includes("`") || opt.includes("**")) {
        throw new Error(`${q.id}: invalid option formatting: ${opt}`);
      }
    }
    if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3) {
      throw new Error(`${q.id}: invalid answerIndex ${q.answerIndex}`);
    }
    answerDist[q.answerIndex]++;
    if (q.type === "blank" && (q.prompt.match(/___/g) ?? []).length !== 1) {
      throw new Error(`${q.id}: blank prompt must contain exactly one ___`);
    }
    if (!q.topic?.trim() || !q.explanation?.trim()) {
      throw new Error(`${q.id}: missing topic or explanation`);
    }
  }
  ordered[slug] = list;
}

writeFileSync(outPath, JSON.stringify(ordered, null, 2) + "\n", "utf8");
console.log(`Merged ${expectedSlugs.length} cards / ${total} quizzes -> ${outPath}`);
console.log(`answerIndex distribution: ${JSON.stringify(answerDist)}`);
