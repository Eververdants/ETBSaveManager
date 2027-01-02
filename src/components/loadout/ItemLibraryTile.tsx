import { memo } from "react";
import { cn } from "@/utils/ui/format";
import { useSpringScalePress } from "./useSpringScalePress";

export interface ItemLibraryTileProps {
  name: string;
  label: string;
  active: boolean;
  iconSrc: string | null;
  onPick: (name: string, tileEl: HTMLButtonElement) => void;
}

export const ItemLibraryTile = memo(function ItemLibraryTile({
  name,
  label,
  active,
  iconSrc,
  onPick,
}: ItemLibraryTileProps) {
  // Spring inline transform must NOT fight a CSS transform transition.
  const { ref, handlers } = useSpringScalePress();

  return (
    <button
      ref={ref}
      type="button"
      title={label}
      onClick={(e) => onPick(name, e.currentTarget)}
      {...handlers}
      className={cn(
        "flex h-24 flex-col items-center justify-center gap-1 rounded-group px-1 py-2 text-center outline-none",
        "transition-[background-color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
        active ? "bg-primary/12 ring-2 ring-primary" : "bg-fg/[0.04] hover:bg-fg/[0.08]",
      )}
    >
      {iconSrc && (
        <img
          src={iconSrc}
          alt=""
          loading="lazy"
          draggable={false}
          onError={(e) => {
            e.currentTarget.style.visibility = "hidden";
          }}
          className="h-11 w-11 object-contain drop-shadow-sm"
        />
      )}
      <span className="w-full truncate text-center text-xs leading-4 font-medium text-fg">{label}</span>
    </button>
  );
});
