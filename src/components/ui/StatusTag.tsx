import React from 'react';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-[var(--secondary)] text-[var(--secondary-foreground)] border-[var(--border)]',
  primary: 'bg-[var(--primary)]/12 text-[var(--primary)] border-[var(--primary)]/25',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
  warning: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25',
  danger: 'bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25',
};

export function StatusTag({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
