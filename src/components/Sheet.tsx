import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Open sheets, newest last, so Android back can close the top one (see App). */
const open: (() => void)[] = [];
export const closeTopSheet = (): boolean => {
  const close = open[open.length - 1];
  if (!close) return false;
  close();
  return true;
};

/** Lets Android back close an overlay (a sheet, the photo viewer) while it's open. */
export function useBackClose(onClose: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    open.push(onClose);
    return () => {
      const i = open.lastIndexOf(onClose);
      if (i >= 0) open.splice(i, 1);
    };
  }, [onClose, active]);
}

/** A bottom sheet over the screen. Tapping outside or Android back closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useBackClose(onClose);

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-sumi/40 fade-in" onClick={onClose}>
      <div
        className="pb-safe mx-auto max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-paper px-4 pt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 pb-2">
          <h2 className="flex-1 text-[21px]">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-faint active:bg-line/60">
            <X size={22} />
          </button>
        </div>
        <div className="space-y-4 pb-5">{children}</div>
      </div>
    </div>
  );
}
