import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';

export function Screen({ title, subtitle, onBack, children, right }: {
  title: string;
  subtitle?: ReactNode;
  onBack?: () => void;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fade-in mx-auto max-w-xl px-4 pt-safe pb-28">
      <header className="flex items-start gap-2 pt-3 pb-4">
        {onBack && (
          <button
            onClick={onBack}
            aria-label="Back"
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft active:bg-line/60"
          >
            <ChevronLeft size={26} />
          </button>
        )}
        <div className="min-w-0 flex-1 pt-1">
          <h1 className="text-[28px] leading-tight">{title}</h1>
          {subtitle && <div className="mt-1 text-[15px] text-ink-soft">{subtitle}</div>}
        </div>
        {right}
      </header>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-paper p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="px-1 pt-2 text-lg text-ink">{children}</h2>;
}

export function Button({ children, onClick, kind = 'primary', disabled, className = '' }: {
  children: ReactNode;
  onClick?: () => void;
  kind?: 'primary' | 'quiet' | 'outline';
  disabled?: boolean;
  className?: string;
}) {
  const styles = {
    primary: 'bg-indigo text-paper active:bg-indigo/85',
    outline: 'border border-indigo/40 text-indigo active:bg-indigo-soft',
    quiet: 'text-indigo active:bg-indigo-soft',
  }[kind];
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

/** A full-width tappable list row. */
export function RowButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-3 text-left active:bg-line/40"
    >
      {children}
    </button>
  );
}

/**
 * While the database loads: quiet blocks in the paper colours instead of a blank page or a
 * spinner. They fade in after a moment, so a quick load shows nothing at all.
 */
export function Skeleton({ blocks = ['h-28', 'h-20', 'h-36'] }: { blocks?: string[] }) {
  return (
    <div className="space-y-4" aria-hidden>
      {blocks.map((h, i) => (
        <div key={i} className={`skeleton rounded-2xl border border-line bg-paper ${h}`} />
      ))}
    </div>
  );
}
