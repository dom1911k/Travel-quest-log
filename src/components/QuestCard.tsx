import { useState } from 'react';
import { Bath, Camera, Check, Compass, Landmark, MapPin, Mountain, ShoppingBag, UtensilsCrossed, X, type LucideIcon } from 'lucide-react';
import { cityName, WITH_LABEL, type Category, type Quest, type With } from '../lib/trip';
import { dismissQuest, markDoneUndoable } from '../lib/db';
import { takePhoto } from '../lib/photos';
import { lightTap } from '../lib/haptics';
import { toast } from './Toast';

export const CATEGORY_ICON: Record<Category, LucideIcon> = {
  food: UtensilsCrossed,
  shops: ShoppingBag,
  nature: Mountain,
  onsen: Bath,
  temples: Landmark,
  photo: Camera,
  wildcard: Compass,
  other: MapPin,
};

const ENERGY: Record<string, string> = { low: 'low energy', medium: 'some energy', high: 'high energy' };
const COST: Record<string, string> = { cheap: '¥', mid: '¥¥', splurge: '¥¥¥' };

export function questChips(q: Quest, showCity = false): string[] {
  const chips: string[] = [];
  if (showCity && q.city !== 'any') chips.push(cityName(q.city));
  if (q.duration) chips.push(q.duration);
  if (q.energy) chips.push(ENERGY[q.energy] ?? q.energy);
  if (q.cost) chips.push(COST[q.cost] ?? q.cost);
  if (q.weather === 'rain') chips.push('good in rain');
  if (q.weather === 'dry') chips.push('needs dry weather');
  if (q.carOnly) chips.push('car day');
  if (q.dateHint) chips.push(q.dateHint.replace('..', ' – '));
  if (q.with === 'solo') chips.push('just me');
  if (q.with === 'risa') chips.push('with Risa');
  return chips;
}

/** "Not for me", with Undo for five seconds. */
export async function notForMe(q: Quest) {
  const undo = await dismissQuest(q.id);
  lightTap();
  toast('Not for me. It’s under Dismissed', { undo });
}

/** A quest at a glance. `dismiss`: a "Not for me" button on open quests. */
export function QuestCard({ q, why = false, showCity = false, onClick, dismiss = false }: { q: Quest; why?: boolean; showCity?: boolean; onClick?: () => void; dismiss?: boolean }) {
  const Icon = CATEGORY_ICON[q.category] ?? MapPin;
  const done = q.status === 'done';
  const body = (
    <div className={`flex items-start gap-3 ${q.status === 'dismissed' ? 'opacity-50' : ''}`}>
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${done ? 'bg-matcha/15 text-matcha' : 'bg-indigo-soft text-indigo'}`}>
        {done ? <Check size={18} strokeWidth={2.6} /> : <Icon size={18} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[17px] leading-snug wrap-anywhere">{q.title}</span>
        {q.titleJa && <span className="block text-[13px] text-ink-faint wrap-anywhere">{q.titleJa}</span>}
        {why && q.why && <span className="mt-1 block text-[14px] leading-snug text-ink-soft">{q.why}</span>}
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {q.source === 'mine' && <span className="rounded-full bg-indigo-soft px-2 py-0.5 text-[12px] font-semibold text-indigo">Mine</span>}
          {questChips(q, showCity).map((c) => (
            <span key={c} className="rounded-full bg-washi px-2 py-0.5 text-[12px] text-ink-soft">
              {c}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
  if (!onClick) return body;
  const quick = q.category === 'photo' && q.status === 'open';
  return (
    <div className="flex items-stretch rounded-2xl border border-line bg-paper">
      <button onClick={onClick} className="block min-w-0 flex-1 rounded-2xl p-3.5 text-left active:bg-line/40">
        {body}
      </button>
      {quick && <QuickShot q={q} />}
      {dismiss && q.status === 'open' && (
        <button
          onClick={() => void notForMe(q)}
          aria-label={`Not for me: ${q.title}`}
          className="flex w-11 shrink-0 items-start justify-center rounded-r-2xl pt-4 text-ink-faint active:bg-line/40"
        >
          <X size={17} />
        </button>
      )}
    </div>
  );
}

/** On an open photo quest: take the photo and it's done, in one go. The line can come later. */
function QuickShot({ q }: { q: Quest }) {
  const [busy, setBusy] = useState(false);
  const shoot = async () => {
    setBusy(true);
    try {
      const s = await takePhoto();
      if (!s) return;
      const undo = await markDoneUndoable(q.id, undefined, [s.path]);
      lightTap();
      toast('Done. It’s in the Album', { undo });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      onClick={() => void shoot()}
      disabled={busy}
      aria-label={`Take the photo for “${q.title}” and mark it done`}
      className="flex w-14 shrink-0 items-center justify-center rounded-r-2xl border-l border-line text-indigo active:bg-indigo-soft disabled:opacity-40"
    >
      <Camera size={21} />
    </button>
  );
}

/** Either / Just me / With Risa. */
export function WithPicker({ value, onChange }: { value: With; onChange: (w: With) => void }) {
  return (
    <div className="flex gap-2">
      {(['either', 'solo', 'risa'] as With[]).map((w) => (
        <button
          key={w}
          onClick={() => onChange(w)}
          className={`min-h-10 flex-1 rounded-full border px-3 text-[14px] font-semibold ${
            value === w ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'
          }`}
        >
          {WITH_LABEL[w]}
        </button>
      ))}
    </div>
  );
}
