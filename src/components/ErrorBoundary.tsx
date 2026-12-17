import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred in Para Khata.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Para Khata ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          friendly = `Database ${parsed.operationType || 'operation'} error on ${parsed.path || 'record'}: ${parsed.error}`;
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-light-surface-container-lowest border border-light-error rounded-md p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3 text-light-error">
              <span className="material-symbols-outlined text-2xl" aria-hidden="true">
                error
              </span>
              <h1 className="font-headline text-xl font-semibold">Something went wrong</h1>
            </div>
            <p className="font-body text-sm text-light-on-surface-variant break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-12 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              Reload Para Khata
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
