// Run the live agent from the terminal and save the guide.
//   node scripts/generate.mjs "Calendly"            -> docs/generated/calendly.json
//   node scripts/generate.mjs "Calendly" --library  -> guides/calendly.json (then review it and run npm run check)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const f of [".env.local", ".env"]) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const { generateGuide } = await import("../api/_lib/providers.js");

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ""; };
const toLibrary = args.includes("--library");
const asExample = args.includes("--example");
const useCase = {
  capability: flag("--does"),
  audience: args.includes("--own-org") ? "own_org" : "external",
  callback: args.includes("--localhost") ? "localhost" : "hosted",
};
const valued = new Set(["--does"].flatMap((f) => [f, flag(f)]));
const query = args.filter((a) => !a.startsWith("--") && !valued.has(a)).join(" ").trim();
if (!query) { console.error('usage: node scripts/generate.mjs "<app>" [--does "what the agent does"] [--own-org] [--localhost] [--library | --example]'); process.exit(1); }

const t0 = Date.now();
const events = [];
const result = await generateGuide(query, (e) => {
  if (e.type === "ping") return;
  events.push({ s: Math.round((Date.now() - t0) / 1000), type: e.type, label: e.label ?? e.reason ?? e.explanation ?? "" });
  console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s  ${e.type.padEnd(13)} ${e.label ?? e.reason ?? ""}`);
}, { useCase });
if (!result?.guide) { console.log("\nNo guide produced (clarification needed or not an OAuth app)."); process.exit(0); }
const { guide, stats } = result;
const dir = path.join(root, toLibrary ? "guides" : asExample ? "examples" : "docs/generated");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${guide.id}.json`);
if (asExample) {
  // a recorded live run: the guide plus the run log, shown read-only on the site
  fs.writeFileSync(file, JSON.stringify({ recorded_at: new Date().toISOString(), query, use_case: useCase, stats, events, guide }, null, 2));
  const idx = path.join(dir, "index.json");
  const list = fs.existsSync(idx) ? JSON.parse(fs.readFileSync(idx, "utf8")) : [];
  const entry = { id: guide.id, app: guide.app, difficulty: guide.verdict.difficulty, headline: guide.verdict.headline, capability: useCase.capability, recorded_at: new Date().toISOString().slice(0, 10), seconds: Math.round((Date.now() - t0) / 1000), fallback: Boolean(stats.fallback) };
  fs.writeFileSync(idx, JSON.stringify([entry, ...list.filter((e) => e.id !== guide.id)], null, 2));
} else {
  fs.writeFileSync(file, JSON.stringify(guide, null, 2));
}
console.log(`\nwrote ${path.relative(root, file)}  (${JSON.stringify(stats)})`);
