import type { LucideIcon } from "lucide-react";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Info,
  PanelLeft,
  Pin,
  Plus,
  Puzzle,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { Icon } from "@/components/ui/Icon";
import type { SidebarGlyphName } from "@/types/ui";

/**
 * Sidebar glyphs, backed by the shared Lucide icon set.
 *
 * Kept as a named wrapper because the menu config refers to glyphs by name and
 * the chrome uses a slightly lighter stroke than content-area icons.
 */
const GLYPHS: Record<SidebarGlyphName, LucideIcon> = {
  archives: Archive,
  create: Plus,
  mods: Puzzle,
  trash: Trash2,
  about: Info,
  settings: Settings,
  search: Search,
  pin: Pin,
  sidebar: PanelLeft,
  back: ChevronLeft,
  forward: ChevronRight,
};

export default function SidebarGlyph({
  name,
  className,
  strokeWidth = 1.75,
}: {
  name: SidebarGlyphName;
  className?: string;
  strokeWidth?: number;
}) {
  return <Icon icon={GLYPHS[name]} strokeWidth={strokeWidth} className={className} />;
}
