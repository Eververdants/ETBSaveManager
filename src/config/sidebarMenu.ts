import type { MenuConfig } from "@/types/ui";

/**
 * Sidebar menu configuration.
 *
 * `route` is the logical key used for active-state matching, while `to` is the
 * real router path. Keeping them separate avoids having to guess a path from
 * the key (e.g. "CreateArchive" actually opens the create-mode chooser).
 */
export const topMenuItems: MenuConfig[] = [
  {
    id: 1,
    textKey: "sidebar.archiveList",

    glyph: "archives",
    action: "openArchiveList",
    descriptionKey: "archive.listDescription",
    route: "Home",
    to: "/",
  },
  {
    id: 2,
    textKey: "sidebar.createArchive",

    glyph: "create",
    action: "createNewArchive",
    descriptionKey: "archive.createDescription",
    route: "CreateArchive",
    to: "/select-create-mode",
    accent: true,
  },
  {
    id: 7,
    textKey: "sidebar.mods",

    glyph: "mods",
    action: "openMods",
    descriptionKey: "mods.description",
    route: "Mods",
    to: "/mods",
  },
  {
    id: 8,
    textKey: "sidebar.trash",

    glyph: "trash",
    action: "openTrash",
    descriptionKey: "archive.trashDescription",
    route: "Trash",
    to: "/trash",
  },
];

/** Sidebar menu configuration (bottom section). */
export const bottomMenuItems: MenuConfig[] = [
  {
    id: 6,
    textKey: "sidebar.settings",

    glyph: "settings",
    action: "openSettings",
    descriptionKey: "settings.description",
    route: "Settings",
    to: "/settings",
  },
  {
    id: 5,
    textKey: "sidebar.about",

    glyph: "about",
    action: "showAbout",
    descriptionKey: "about.description",
    route: "About",
    to: "/about",
  },
];

export const getAllMenuItems = (): { top: MenuConfig[]; bottom: MenuConfig[] } => ({
  top: topMenuItems,
  bottom: bottomMenuItems,
});
