/**
 * Build the Tauri updater manifest (latest.json) from the signed NSIS
 * installers produced by the release build matrix.
 *
 * Usage:
 *   node scripts/generate-updater-manifest.mjs <artifacts-dir> <output-file> <tag> <owner/repo>
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [artifactsDir, outputFile, tagName, repository] = process.argv.slice(2);

if (!artifactsDir || !outputFile || !tagName || !repository) {
  console.error("Usage: node scripts/generate-updater-manifest.mjs <artifacts-dir> <output-file> <tag> <owner/repo>");
  process.exit(1);
}

const version = tagName.replace(/^v/i, "");
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`Invalid release tag "${tagName}": expected a SemVer tag like v3.5.0 or v3.5.0-Beta-1`);
  process.exit(1);
}

// Tauri updater platform keys for the NSIS targets built by release.yml.
const ARCH_TO_PLATFORM = {
  x64: "windows-x86_64",
  x86: "windows-i686",
  arm64: "windows-aarch64",
};

function collectFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      files.push({ name: entry.name, path: fullPath });
    }
  }
  return files;
}

const files = collectFiles(artifactsDir);
const byName = new Map(files.map((file) => [file.name, file]));
const platforms = {};

for (const file of files) {
  const match = file.name.match(/_(x64|x86|arm64)-setup\.exe$/);
  if (!match) continue;

  const arch = match[1];
  const platform = ARCH_TO_PLATFORM[arch];
  if (platform in platforms) {
    throw new Error(`Duplicate installer for ${arch}: ${file.name}`);
  }

  const sigFile = byName.get(`${file.name}.sig`);
  if (!sigFile) {
    throw new Error(`Missing signature file for ${file.name}`);
  }

  const signature = readFileSync(sigFile.path, "utf-8").trim();
  if (!signature) {
    throw new Error(`Empty signature file for ${file.name}`);
  }

  // GitHub replaces spaces with dots when uploading release assets, so the
  // public download URL uses the sanitized name, not the local file name.
  const assetName = file.name.replaceAll(" ", ".");

  platforms[platform] = {
    signature,
    url: `https://github.com/${repository}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(assetName)}`,
  };
}

const missing = Object.values(ARCH_TO_PLATFORM).filter((platform) => !(platform in platforms));
if (missing.length > 0) {
  throw new Error(`Missing signed installer artifacts for: ${missing.join(", ")}`);
}

const manifest = {
  version,
  notes: `Release notes: https://github.com/${repository}/releases/tag/${encodeURIComponent(tagName)}`,
  pub_date: new Date().toISOString(),
  platforms,
};

writeFileSync(outputFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
console.log(`Wrote ${outputFile} for v${version} (${Object.keys(platforms).join(", ")})`);
