import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/loader";
import { releaseNotesData } from "@/i18n";
import { APP_VERSION } from "@/config/version";
import Icon from "@/components/ui/Icon";
import { useAppStore } from "@/stores/appStore";
import notify from "@/services/notificationService";

export default function About() {
  const { t, locale } = useI18n();
  const developerModeEnabled = useAppStore((s) => s.developerModeEnabled);
  const setDeveloperMode = useAppStore((s) => s.setDeveloperMode);
  const [clicks, setClicks] = useState(0);

  const notes = useMemo<Array<Record<string, unknown>>>(() => {
    const data = releaseNotesData[locale] ?? releaseNotesData["en-US"];
    if (!data) return [];
    const raw = data as { version?: string; sections?: unknown[]; notes?: unknown[] };
    if (Array.isArray(raw.sections)) return raw.sections as Array<Record<string, unknown>>;
    if (Array.isArray(raw.notes)) return raw.notes as Array<Record<string, unknown>>;
    return Object.entries(data)
      .filter(([key]) => key !== "version")
      .map(([key, value]) => ({ title: key, items: Array.isArray(value) ? value : [] }));
  }, [locale]);

  const onVersionClick = () => {
    if (developerModeEnabled) return;
    const next = clicks + 1;
    setClicks(next);
    if (next >= 5) {
      setDeveloperMode(true);
      notify.success(t("about.developerModeActivated"));
      setClicks(0);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="flex flex-col items-center gap-3 rounded-card border border-line bg-surface p-8 text-center shadow-card">
        <img src="/app-icon.png" alt="" className="h-20 w-20 rounded-sheet shadow-card" />
        <h1 className="text-2xl font-bold tracking-tight text-fg">{t("app.name")}</h1>
        <p className="text-sm text-fg-secondary">{t("about.tagline")}</p>
        <button
          type="button"
          onClick={onVersionClick}
          className="rounded-pill bg-surface-2 px-4 py-1.5 text-xs font-medium text-fg-secondary transition hover:bg-surface-hover"
        >
          {t("about.version")} {APP_VERSION}
        </button>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <a
            href="https://github.com/Eververdants/ETBSaveManager"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover"
          >
            <Icon icon={["fab", "github"]} />
            GitHub
          </a>
          <a
            href="https://github.com/Eververdants/ETBSaveManager/releases"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover"
          >
            <Icon icon={["fas", "download"]} />
            Releases
          </a>
        </div>
      </div>

      <section className="mt-6 rounded-card border border-line bg-surface/70 p-6 shadow-card">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-fg">
          <Icon icon={["fas", "info-circle"]} className="text-fg-tertiary" />
          {t("about.appInfo")}
        </h2>
        <dl className="grid grid-cols-[120px_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="text-fg-tertiary">{t("about.author")}</dt>
          <dd className="text-fg">{t("about.authorName")}</dd>
          <dt className="text-fg-tertiary">{t("about.license")}</dt>
          <dd className="text-fg">{t("about.licenseName")}</dd>
          <dt className="text-fg-tertiary">{t("about.version")}</dt>
          <dd className="text-fg">{APP_VERSION}</dd>
          <dt className="text-fg-tertiary">{t("about.contact")}</dt>
          <dd className="text-fg">
            <a
              className="text-primary hover:underline"
              href="https://github.com/Eververdants/ETBSaveManager/issues"
              target="_blank"
              rel="noreferrer"
            >
              GitHub Issues
            </a>
          </dd>
        </dl>
      </section>

      <section className="mt-6 rounded-card border border-line bg-surface/70 p-6 shadow-card">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
          <Icon icon={["fas", "file-alt"]} className="text-fg-tertiary" />
          {t("about.releaseNotes")}
          {notes.length > 0 && (
            <span className="rounded-pill bg-surface-2 px-2 py-0.5 text-[10px] font-normal text-fg-secondary">
              v{String(notes[0].version ?? notes[0].title ?? "")}
            </span>
          )}
        </h2>
        {notes.length === 0 ? (
          <p className="text-sm text-fg-tertiary">{t("noReleaseNotes")}</p>
        ) : (
          <div className="space-y-4">
            {notes.map((note: Record<string, unknown>, i) => {
              const title = String(note.title ?? note.version ?? `#${i + 1}`);
              const items = Array.isArray(note.items)
                ? (note.items as unknown[]).map(String)
                : Array.isArray(note.changes)
                  ? (note.changes as unknown[]).map(String)
                  : typeof note.content === "string"
                    ? [note.content]
                    : [];
              return (
                <div key={i}>
                  <h3 className="mb-1.5 text-sm font-semibold text-fg">{title}</h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-fg-secondary">
                    {items.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="mt-8 text-center text-xs text-fg-tertiary">
        <p>{t("about.acknowledgements")}</p>
        <p className="mt-1">{t("archive.thanks")}</p>
        <p className="mt-2 opacity-70">{t("archive.disclaimer")}</p>
      </div>
    </div>
  );
}
