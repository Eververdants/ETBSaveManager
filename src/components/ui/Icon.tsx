import type { LucideIcon } from "lucide-react";
import { cn } from "@/utils/ui/format";

/**
 * Shared Lucide icon wrapper.
 *
 * `size="1em"` keeps the old `text-*` sizing contract: an icon inherits the
 * surrounding font size unless a caller passes explicit `h-* w-*` classes.
 * Lucide is stroke-based, so the default stroke is slightly lighter than 2 to
 * sit next to the sidebar's custom 1.75px glyphs.
 */
export function Icon({
  icon: Glyph,
  className,
  spin,
  strokeWidth = 1.8,
}: {
  icon: LucideIcon;
  className?: string;
  spin?: boolean;
  strokeWidth?: number;
}) {
  return (
    <Glyph
      size="1em"
      strokeWidth={strokeWidth}
      aria-hidden="true"
      className={cn("shrink-0", spin && "animate-spin", className)}
    />
  );
}

export default Icon;
