import { useNavigate } from "react-router-dom";
import { ArrowRight, Pencil, Zap, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import Icon from "@/components/ui/Icon";

export default function SelectCreateMode() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const modes: Array<{
    id: string;
    icon: LucideIcon;
    title: string;
    desc: string;
    route: string;
    tone: string;
  }> = [
    {
      id: "classic",
      icon: Pencil,
      title: t("createMode.classic.title"),
      desc: t("createMode.classic.desc"),
      route: "/create-archive",
      tone: "from-[color-mix(in_srgb,var(--primary)_18%,transparent)]",
    },
    {
      id: "quick",
      icon: Zap,
      title: t("createMode.quick.title"),
      desc: t("createMode.quick.desc"),
      route: "/quick-create-archive",
      tone: "from-[color-mix(in_srgb,var(--color-purple-feature,#8b5cf6)_18%,transparent)]",
    },
  ];

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-3xl">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-fg">{t("createMode.title")}</h1>
          <p className="mt-1 text-sm text-fg-secondary">{t("createMode.subtitle")}</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {modes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => navigate(mode.route)}
              className={`group flex flex-col items-start gap-4 rounded-surface border border-line bg-surface p-7 text-left shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card-hover`}
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-group bg-surface-2 text-2xl text-primary transition group-hover:scale-105">
                <Icon icon={mode.icon} />
              </span>
              <span className="text-lg font-semibold text-fg">{mode.title}</span>
              <span className="text-sm leading-6 text-fg-secondary">{mode.desc}</span>
              <span className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-primary">
                {t("createMode.confirm")}
                <Icon icon={ArrowRight} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
