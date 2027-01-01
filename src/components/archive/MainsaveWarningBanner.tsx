import { TriangleAlert } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import Icon from "@/components/ui/Icon";

export function MainsaveWarningBanner({ error }: { error?: string | null }) {
  const { t } = useI18n();
  return (
    <div className="mb-4 flex w-full items-start gap-3 rounded-surface border border-warn/35 bg-warn-soft px-4 py-3 text-sm text-fg">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-warn/20 text-warn">
        <Icon icon={TriangleAlert} className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0">
        <p className="font-semibold">{t("archive.mainsaveWarning.title")}</p>
        <p className="mt-1 text-xs leading-5 text-fg-secondary">{t("archive.mainsaveWarning.description")}</p>
        {error && (
          <p className="mt-1.5 rounded-control bg-black/5 px-2 py-1 font-mono text-[11px] break-all text-fg-secondary">
            {t("archive.mainsaveWarning.errorLabel")}
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export default MainsaveWarningBanner;
