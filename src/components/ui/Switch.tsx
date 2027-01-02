import { cn } from "@/utils/ui/format";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** 40×24 capsule with a 16px thumb and 4px inset on every side. */
export default function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-pill transition-colors duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] disabled:opacity-40",
        checked ? "bg-primary" : "bg-fg/[0.16]",
      )}
    >
      <span
        className={cn(
          "pointer-events-none absolute top-1 left-1 h-4 w-4 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.24)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}
