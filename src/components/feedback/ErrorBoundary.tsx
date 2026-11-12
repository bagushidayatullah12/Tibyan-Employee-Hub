import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error inside ErrorBoundary:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--nx-canvas)] text-[var(--nx-text)] p-6">
          <div className="max-w-md w-full rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-8 text-center space-y-5">
            <div className="w-24 h-24 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-9 h-9 stroke-[1.5]" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl [font-weight:var(--nx-display-weight,300)] tracking-tight text-[var(--nx-text)]">
                Terjadi Kendala pada Sistem
              </h2>
              <p className="text-[15px] text-[var(--nx-text-2)] leading-relaxed">
                Aplikasi mengalami kesalahan yang tidak terduga. Silakan coba muat ulang halaman.
              </p>
            </div>
            {this.state.error && (
              <div className="text-xs bg-[var(--nx-field)] p-4 rounded-[16px] text-start font-mono overflow-auto max-h-32 text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                {this.state.error.message}
              </div>
            )}
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full h-12 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] inline-flex items-center justify-center gap-2 text-[15px] font-medium cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
