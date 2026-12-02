import React from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useAuth();
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="glass-surface flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm shadow-lg"
        >
          {toast.tone === 'error' ? (
            <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : toast.tone === 'info' ? (
            <Info className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className="flex-1 text-xs font-medium text-[var(--foreground)]">{toast.title}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
