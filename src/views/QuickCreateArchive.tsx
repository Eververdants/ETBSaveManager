import { useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/loader";

export default function QuickCreateArchive() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">{t("quickCreate.title")}</h1>
      <button type="button" className="mt-4 rounded-pill bg-primary px-4 py-2 text-sm text-white" onClick={() => navigate("/")}>
        {t("common.back")}
      </button>
    </div>
  );
}
