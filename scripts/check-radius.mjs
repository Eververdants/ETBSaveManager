#!/usr/bin/env node
/**
 * Radius system guard — see docs/design/radius.md.
 *
 * Fails when:
 *   1. tailwind.css and src/styles/radius.ts disagree on the scale
 *   2. another stylesheet re-declares --radius-*
 *   3. a component hard-codes `rounded-[Npx]`
 *   4. a component falls back to Tailwind's default radius utilities
 *   5. a legacy token name (tag/tile/panel/card/modal) comes back
 *   6. CSS hard-codes border-radius instead of using a token
 *
 * Runs as the second half of `pnpm test:unit`, because Vitest cannot read the
 * raw CSS file (all CSS imports are empty under its default config).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "src");
const errors = [];

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const files = walk(src);
const tsFiles = files.filter((file) => /\.tsx?$/.test(file));
const cssFiles = files.filter((file) => file.endsWith(".css"));

// ── 1. TS mirror ───────────────────────────────────────────────────────────
const radiusTs = readFileSync(join(src, "styles", "radius.ts"), "utf8");
const block = radiusTs.match(/export const RADIUS = \{([\s\S]*?)\} as const;/)?.[1];
if (!block) {
  errors.push("src/styles/radius.ts: could not find `export const RADIUS = { ... } as const`");
}
const tokens = Object.fromEntries(
  [...(block ?? "").matchAll(/^\s*([a-z]+):\s*(\d+),/gm)].map((match) => [match[1], Number(match[2])]),
);
if (Object.keys(tokens).length === 0) errors.push("src/styles/radius.ts: RADIUS is empty");

// ── 2. CSS tokens ──────────────────────────────────────────────────────────
const tailwindCss = readFileSync(join(src, "styles", "tailwind.css"), "utf8");
const cssTokens = Object.fromEntries(
  [...tailwindCss.matchAll(/--radius-([a-z]+):\s*(\d+)px;/g)].map((match) => [match[1], Number(match[2])]),
);
for (const [name, value] of Object.entries(tokens)) {
  if (cssTokens[name] !== value) {
    errors.push(`tailwind.css: --radius-${name} should be ${value}px (found ${cssTokens[name] ?? "nothing"})`);
  }
}
for (const name of Object.keys(cssTokens)) {
  if (!(name in tokens)) errors.push(`tailwind.css: --radius-${name} has no RADIUS entry in radius.ts`);
}
for (const [name, value] of Object.entries(tokens)) {
  if (name !== "pill" && value % 4 !== 0) errors.push(`radius.ts: ${name}=${value} is not a multiple of 4`);
}

// ── 3. one declaration site ────────────────────────────────────────────────
for (const file of cssFiles) {
  if (file.endsWith(join("styles", "tailwind.css"))) continue;
  const css = readFileSync(file, "utf8");
  if (/--radius-[a-z-]+\s*:/.test(css)) {
    errors.push(`${relative(root, file)}: declares --radius-* outside tailwind.css`);
  }
}

// ── 4. components ──────────────────────────────────────────────────────────
const arbitrary = /rounded-\[\d+(?:\.\d+)?px\]/g;
const legacy = /\brounded-(?:tag|tile|panel|card|modal)\b/;
const tailwindDefaults = /\brounded-(?:xs|sm|md|lg|xl|2xl|3xl|4xl)\b/;

for (const file of tsFiles) {
  const text = readFileSync(file, "utf8");
  const name = relative(root, file);
  for (const match of text.matchAll(arbitrary)) {
    errors.push(`${name}: ${match[0]} — use a radius token`);
  }
  if (legacy.test(text)) errors.push(`${name}: legacy radius token (tag/tile/panel/card/modal)`);
  if (tailwindDefaults.test(text)) errors.push(`${name}: Tailwind default radius utility — use a named radius token`);
}

// ── 5. CSS must reference tokens ───────────────────────────────────────────
for (const file of cssFiles) {
  const css = readFileSync(file, "utf8");
  for (const match of css.matchAll(/border-radius:\s*([^;]+);/g)) {
    if (match[1].trim().startsWith("var(")) continue;
    errors.push(`${relative(root, file)}: border-radius: ${match[1]} — use var(--radius-*)`);
  }
}

if (errors.length > 0) {
  console.error(`\n[radius] ${errors.length} problem(s):\n`);
  for (const message of errors) console.error(`  • ${message}`);
  console.error("\nSee docs/design/radius.md.\n");
  process.exit(1);
}

console.log(`[radius] OK — ${Object.keys(tokens).length} tokens, 4px base, no off-scale radii.`);
