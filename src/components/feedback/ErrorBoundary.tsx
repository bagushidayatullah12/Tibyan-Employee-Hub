// [Prinsip: 01. User Experience] - Pemulihan status aman saat komponen gagal dirender tanpa mengunci sesi.
// [Prinsip: 16. Qualitative Research] - Menyediakan input naratif terbuka agar pengguna dapat melaporkan konteks kendala secara langsung.
// [Prinsip: 19. Empathy Map] - Tata bahasa kendala yang tenang, suportif, dan bebas jargon teknis yang menakutkan.

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Send, CheckCircle2 } from 'lucide-react';
import { uxTelemetryService } from '../../services/uxTelemetryService';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  qualitativeNote: string;
  feedbackSubmitted: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    qualitativeNote: '',
    feedbackSubmitted: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error inside ErrorBoundary:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, qualitativeNote: '', feedbackSubmitted: false });
    window.location.reload();
  };

  private handleSendFeedback = () => {
    if (!this.state.qualitativeNote.trim()) return;
    uxTelemetryService.recordQualitativeFeedback({
      source: 'error_boundary',
      category: 'render_error',
      narrative: this.state.qualitativeNote,
    });
    this.setState({ feedbackSubmitted: true });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--nx-canvas)] text-[var(--nx-ink)] p-6">
          <div className="max-w-md w-full rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-8 text-center space-y-5 text-[var(--nx-ink)]">
            <div className="text-[var(--nx-ink)] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-10 h-10 stroke-[1.5]" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-[22px] [font-weight:var(--nx-display-weight,700)] tracking-tight text-[var(--nx-ink)] leading-snug">
                Terjadi Kendala pada Sistem
              </h2>
              <p className="text-[13px] sm:text-sm text-[var(--nx-ink)] opacity-80 leading-relaxed">
                Tenang, data akun Anda tetap aman tersimpan. Halaman ini perlu dimuat ulang sebentar agar kembali normal.
              </p>
            </div>
            {this.state.error && (
              <div className="text-xs bg-[var(--nx-field)] p-4 rounded-[16px] text-start font-mono overflow-auto max-h-32 text-[var(--nx-ink)] border border-[var(--nx-hairline)]">
                {this.state.error.message}
              </div>
            )}

            {/* [Prinsip: 16. Qualitative Research] - Catatan konteks pengguna saat galat terjadi */}
            {this.state.feedbackSubmitted ? (
              <div className="flex items-center justify-center gap-2 text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[16px] p-3">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Catatan kendala Anda berhasil dicatat untuk perbaikan tim.</span>
              </div>
            ) : (
              <div className="text-start space-y-2">
                <label htmlFor="error-boundary-feedback" className="block text-xs font-semibold text-[var(--nx-ink)]">
                  Apa yang sedang Anda lakukan sebelum ini? (Opsional)
                </label>
                <div className="flex gap-2">
                  <input
                    id="error-boundary-feedback"
                    type="text"
                    value={this.state.qualitativeNote}
                    onChange={(e) => this.setState({ qualitativeNote: e.target.value })}
                    placeholder="Contoh: Menekan tombol simpan slip gaji..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] placeholder:text-[var(--nx-ink)]/50"
                  />
                  <button
                    type="button"
                    onClick={this.handleSendFeedback}
                    disabled={!this.state.qualitativeNote.trim()}
                    aria-label="Kirim catatan kendala"
                    className="min-w-[44px] min-h-[44px] px-3 rounded-[14px] border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full h-10 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] inline-flex items-center justify-center gap-2 text-[13px] sm:text-sm font-semibold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
