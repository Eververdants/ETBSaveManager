import type { CSSProperties, ReactNode } from "react";
import { useThemeStore } from "@/styles/themeStore";
import { cn } from "@/lib/utils";

/** Light (Moonstone) keeps --bg-elevated equal to secondary; lift it to clean white. */
export function useSettingsSurfaceStyle(): CSSProperties {
  const themeId = useThemeStore((s) => s.currentThemeId);
  return {
    backgroundColor:
      !themeId || themeId === "light" ? "#ffffff" : "color-mix(in srgb, var(--bg-elevated) 92%, white 8%)",
  };
}

export function SettingsGroup({
  id,
  title,
  children,
  className,
}: {
  id?: string;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const surfaceStyle = useSettingsSurfaceStyle();
  return (
    <section id={id} className={cn("scroll-mt-6", className)}>
      {title && <h2 className="mb-2 h-5 px-1 text-xs leading-5 font-semibold text-fg-secondary">{title}</h2>}
      <div
        style={surfaceStyle}
        className="divide-y divide-fg/[0.06] overflow-hidden rounded-surface shadow-[0_2px_16px_rgba(0,0,0,0.04)]"
      >
        {children}
      </div>
    </section>
  );
}

export function SettingsRow({
  label,
  description,
  descriptionClassName,
  children,
  className,
}: {
  label: string;
  description?: string;
  descriptionClassName?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-12 flex-wrap items-center justify-between gap-4 px-4 py-3", className)}>
      <div className="min-w-32 flex-1">
        <div className="text-[13px] leading-5 font-medium text-fg">{label}</div>
        {description && (
          <div className={cn("mt-1 text-xs leading-4 text-fg-tertiary", descriptionClassName)}>{description}</div>
        )}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
