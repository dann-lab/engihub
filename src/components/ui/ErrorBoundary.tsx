import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
    return { hasError: true, message: error?.message || 'Unexpected rendering issue' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-8 text-center">
            <AlertTriangle className="w-10 h-10 text-[#E85D04] mx-auto mb-4" />
            <h1 className="font-display font-bold text-xl text-slate-900 dark:text-white mb-2">
              Something went sideways on this screen
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
              Reload the page to continue. If this keeps happening, check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload NIGINE
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
