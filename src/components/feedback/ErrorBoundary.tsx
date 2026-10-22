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
        <div className="min-h-screen flex items-center justify-center bg-background dark:bg-background-dark p-6">
          <div className="max-w-md w-full neu-surface p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-feedback-danger/10 text-feedback-danger flex items-center justify-center mx-auto shadow-inner">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-appText dark:text-appText-dark">
                Terjadi Kendala pada Sistem
              </h2>
              <p className="text-sm text-appText-muted dark:text-appText-darkMuted leading-relaxed">
                Aplikasi mengalami kesalahan yang tidak terduga. Silakan coba muat ulang halaman.
              </p>
            </div>
            {this.state.error && (
              <div className="text-xs bg-black/5 dark:bg-white/5 p-3 rounded-xl text-left font-mono overflow-auto max-h-32 text-appText-muted dark:text-appText-darkMuted">
                {this.state.error.message}
              </div>
            )}
            <button
              onClick={this.handleRetry}
              className="btn-primary w-full"
            >
              <RotateCcw className="w-4 h-4 mr-2" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
