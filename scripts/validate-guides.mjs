// Validates every guides/*.json against the schema and checks evidence references.
import fs from "node:fs";
import { GuideSchema } from "../api/_lib/schema.js";

const dir = new URL("../guides/", import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json");
let bad = 0;
const index = [];
for (const f of files) {
  const data = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"));
  const r = GuideSchema.safeParse(data);
  if (!r.success) {
    bad++;
    console.log(`✗ ${f}`);
    for (const i of r.error.issues.slice(0, 15)) console.log(`   ${i.path.join(".")}: ${i.message}`);
    continue;
  }
  const g = r.data;
  const ids = new Set(g.evidence.map((e) => e.id));
  const refs = [...g.phases.flatMap((p) => p.steps.flatMap((s) => s.evidence)), ...g.gotchas.flatMap((x) => x.evidence)];
  const dangling = [...new Set(refs.filter((x) => !ids.has(x)))];
  const unsupported = g.phases.flatMap((p) => p.steps).filter((s) => !s.evidence.length).length;
  const kinds = g.evidence.reduce((a, e) => ((a[e.kind] = (a[e.kind] || 0) + 1), a), {});
  if (dangling.length) { bad++; console.log(`✗ ${f} dangling evidence refs: ${dangling.join(", ")}`); continue; }
  console.log(`✓ ${f}  ${g.verdict.difficulty}  steps=${g.phases.flatMap((p) => p.steps).length} unsupported_steps=${unsupported} evidence=${JSON.stringify(kinds)}`);
  index.push({ id: g.id, app: g.app, provider: g.provider, category: g.category, difficulty: g.verdict.difficulty, headline: g.verdict.headline, time_to_first_connection: g.verdict.time_to_first_connection, time_to_production: g.verdict.time_to_production, website: g.website });
}
const order = { easy: 0, moderate: 1, hard: 2, very_hard: 3 };
index.sort((a, b) => order[a.difficulty] - order[b.difficulty] || a.app.localeCompare(b.app));
fs.writeFileSync(new URL("index.json", dir), JSON.stringify(index, null, 2));
console.log(`${files.length - bad}/${files.length} valid; wrote guides/index.json`);
process.exit(bad ? 1 : 0);
