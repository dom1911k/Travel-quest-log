import { useLiveQuery } from 'dexie-react-hooks';
import { getMeta } from '../lib/db';
import type { Collection } from '../lib/trip';

/** After a photo: one tap also puts it in a collection ("Where I sat", hikes, baths…). Optional. */
export function CollectionChips({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const collections = useLiveQuery(() => getMeta<Collection[]>('collections', []), []) ?? [];
  if (!collections.length) return null;
  return (
    <div>
      <p className="mb-1.5 text-[13px] text-ink-faint">Also in a collection?</p>
      <div className="flex flex-wrap gap-1.5">
        {collections.map((c) => {
          const on = value === c.id;
          return (
            <button
              key={c.id}
              onClick={() => onChange(on ? undefined : c.id)}
              aria-pressed={on}
              className={`min-h-9 rounded-full border px-3 py-1 text-left text-[13px] ${on ? 'border-indigo bg-indigo-soft font-semibold text-indigo' : 'border-line text-ink-soft active:bg-line/40'}`}
            >
              {c.title}
            </button>
          );
        })}
      </div>
    </div>
  );
}
