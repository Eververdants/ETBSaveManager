/**
 * Nexus tag → display label.
 *
 * The API always returns English tag names; the raw name stays the filter key so the data
 * layer never depends on the UI language. Labels live under `mods.nexus.tags.*`; a tag we
 * have not mapped yet falls back to its English name instead of showing a key.
 */
const TAG_SLUGS: Record<string, string> = {
  Gameplay: "gameplay",
  "Quality of Life": "qualityOfLife",
  "AI-Generated Content": "aiGenerated",
  "User Interface": "userInterface",
  "Utilities for Players": "playerUtilities",
  "Character Preset": "characterPreset",
  Textures: "textures",
  "AI Media": "aiMedia",
  Translation: "translation",
  "Saved games": "savedGames",
  Cheating: "cheating",
  ReShade: "reshade",
  "AI Assisted": "aiAssisted",
  English: "english",
  Chinese: "chinese",
  "Animation - New": "animationNew",
  "Fair and balanced": "balanced",
  Overhaul: "overhaul",
  "Performance Optimization": "performance",
  "Collection Asset": "collectionAsset",
  "Related to Movies/TV/Books/Other Games": "mediaCrossover",
  Replacer: "replacer",
  "Bug Fixes": "bugFixes",
  "Sound FX": "soundFx",
  Terrain: "terrain",
  "Anime/Hentai Related": "anime",
  Unbalanced: "unbalanced",
  Japanese: "japanese",
};

export function nexusTagKey(name: string): string | null {
  return TAG_SLUGS[name] ?? null;
}

export function nexusTagLabel(name: string, t: (key: string) => string): string {
  const slug = nexusTagKey(name);
  if (!slug) return name;
  const key = `mods.nexus.tags.${slug}`;
  const label = t(key);
  return label === key ? name : label;
}
