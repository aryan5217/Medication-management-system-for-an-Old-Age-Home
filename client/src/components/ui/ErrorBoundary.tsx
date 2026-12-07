import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected interface error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-paper text-ink flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-card border border-rule bg-surface p-6 space-y-4 shadow-card">
            <div className="flex items-start gap-3">
              <div className="rounded-input bg-error-soft p-2 text-error shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h1 className="font-display text-lg font-bold text-ink">Care workspace interrupted</h1>
                <p className="text-xs text-muted leading-relaxed">
                  {this.state.message} Reload the view to continue safely.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => window.location.reload()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload workspace</span>
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
