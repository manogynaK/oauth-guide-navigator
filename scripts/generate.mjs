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
const toLibrary = args.includes("--library");
const query = args.filter((a) => !a.startsWith("--")).join(" ").trim();
if (!query) { console.error('usage: node scripts/generate.mjs "<app name or website>" [--library]'); process.exit(1); }

const t0 = Date.now();
const { guide, stats } = await generateGuide(query, (e) => {
  if (e.type !== "ping") console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s  ${e.type.padEnd(13)} ${e.label ?? ""}`);
});
const dir = path.join(root, toLibrary ? "guides" : "docs/generated");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${guide.id}.json`);
fs.writeFileSync(file, JSON.stringify(guide, null, 2));
console.log(`\nwrote ${path.relative(root, file)}  (${JSON.stringify(stats)})`);
