import { Component, type ErrorInfo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/loader";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundaryInner extends Component<Props & { t: (k: string) => string; onHome: () => void }, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[ErrorBoundary]", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const { t } = this.props;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center text-fg">
        <div className="flex h-16 w-16 items-center justify-center rounded-group bg-danger-soft text-2xl text-danger">
          !
        </div>
        <h2 className="text-xl font-semibold">{t("errorBoundary.title")}</h2>
        <p className="max-w-md text-sm text-fg-secondary">{t("errorBoundary.description")}</p>
        {this.state.error && (
          <pre className="max-w-lg overflow-auto rounded-group bg-surface-2 p-3 text-left text-xs text-fg-tertiary">
            {this.state.error.message}
          </pre>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, error: null })}
            className="rounded-pill border border-line bg-surface-2 px-5 py-2 text-sm"
          >
            {t("errorBoundary.retry")}
          </button>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              this.props.onHome();
            }}
            className="rounded-pill bg-primary px-5 py-2 text-sm text-white"
          >
            {t("errorBoundary.goHome")}
          </button>
        </div>
      </div>
    );
  }
}

export default function ErrorBoundary({ children }: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <ErrorBoundaryInner t={t} onHome={() => navigate("/")}>
      {children}
    </ErrorBoundaryInner>
  );
}
