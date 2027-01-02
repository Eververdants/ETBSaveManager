import type { CSSProperties } from "react";
import { cn } from "@/utils/ui/format";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
  idPrefix?: string;
  controlsId?: (value: T) => string;
}

/** Equal-column track: group 12 = 4px inset + control 8. */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  idPrefix,
  controlsId,
}: SegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const count = Math.max(1, options.length);
  const thumbStyle: CSSProperties = {
    width: `calc((100% - 8px) / ${count})`,
    transform: `translateX(${activeIndex * 100}%)`,
  };

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("relative grid rounded-group bg-fg/[0.06] p-1", className)}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        style={thumbStyle}
        className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-control bg-elevated shadow-[0_1px_4px_rgba(0,0,0,0.12)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
      />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            id={idPrefix ? `${idPrefix}-${option.value}` : undefined}
            type="button"
            aria-pressed={active}
            aria-controls={controlsId?.(option.value)}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative z-10 flex h-8 min-w-0 items-center justify-center rounded-control px-2 text-xs whitespace-nowrap transition-colors duration-150",
              active ? "font-semibold text-fg" : "font-medium text-fg-secondary hover:text-fg",
            )}
          >
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
