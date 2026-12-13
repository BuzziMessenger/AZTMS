import React from 'react';
import { TriangleAlert } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Er is een onverwachte fout opgetreden.' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-xl px-4 py-12">
          <div className="card p-6">
            <div className="flex items-start gap-3">
              <TriangleAlert size={22} className="mt-0.5 shrink-0 text-[var(--danger)]" />
              <div>
                <h1 className="text-xl font-black">Er ging iets mis</h1>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  De toepassing heeft een fout opgevangen. Ververs de pagina om opnieuw te beginnen.
                </p>
                <p className="mono mt-3 break-all rounded-lg bg-[#f7f4ec] p-3 text-xs text-[var(--ink)]">
                  {this.state.message}
                </p>
                <button
                  type="button"
                  className="btn btn-dark mt-4"
                  onClick={() => window.location.reload()}
                >
                  Pagina vernieuwen
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
