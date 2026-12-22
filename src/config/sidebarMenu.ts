import type { MenuConfig } from "@/types/ui";

/** Sidebar menu configuration (top section). */
export const topMenuItems: MenuConfig[] = [
  {
    id: 1,
    textKey: "sidebar.archiveList",
    icon: ["fas", "list"],
    action: "openArchiveList",
    descriptionKey: "archive.listDescription",
    route: "Home",
  },
  {
    id: 2,
    textKey: "sidebar.createArchive",
    icon: ["fas", "plus-circle"],
    action: "createNewArchive",
    descriptionKey: "archive.createDescription",
    route: "CreateArchive",
  },
  {
    id: 7,
    textKey: "sidebar.mods",
    icon: ["fas", "puzzle-piece"],
    action: "openMods",
    descriptionKey: "mods.description",
    route: "Mods",
  },
  {
    id: 8,
    textKey: "sidebar.trash",
    icon: ["fas", "trash-can"],
    action: "openTrash",
    descriptionKey: "archive.trashDescription",
    route: "Trash",
  },
];

/** Sidebar menu configuration (bottom section). */
export const bottomMenuItems: MenuConfig[] = [
  {
    id: 5,
    textKey: "sidebar.about",
    icon: ["fas", "info-circle"],
    action: "showAbout",
    descriptionKey: "about.description",
    route: "About",
  },
  {
    id: 6,
    textKey: "sidebar.settings",
    icon: ["fas", "cog"],
    action: "openSettings",
    descriptionKey: "settings.description",
    route: "Settings",
  },
];

export const getAllMenuItems = (): { top: MenuConfig[]; bottom: MenuConfig[] } => ({
  top: topMenuItems,
  bottom: bottomMenuItems,
});
