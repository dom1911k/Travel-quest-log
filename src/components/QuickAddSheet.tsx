import { useState } from 'react';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { DoneSheet } from './DoneSheet';
import { WithPicker } from './QuestCard';
import { db, quickAdd } from '../lib/db';
import { CATEGORIES, cityName, type Category, type Quest, type With } from '../lib/trip';

/** Ten seconds: a name, a category, the city (defaults to where you are) and an optional link. */
export function QuickAddSheet({
  city,
  cities,
  preset,
  onClose,
}: {
  city: string;
  cities: string[];
  preset?: { title?: string; category?: Category; done?: boolean; duration?: string };
  onClose: () => void;
}) {
  const [title, setTitle] = useState(preset?.title ?? '');
  const [category, setCategory] = useState<Category>(preset?.category ?? 'shops');
  const [where, setWhere] = useState(city);
  const [link, setLink] = useState('');
  const [who, setWho] = useState<With>('either');
  const [done, setDone] = useState(preset?.done ?? false);
  const [added, setAdded] = useState<Quest>();

  const save = async () => {
    const id = await quickAdd({ title, category, city: where, link, duration: preset?.duration, with: who });
    if (!done) return onClose();
    setAdded(await db.quests.get(id));
  };

  if (added) return <DoneSheet quest={added} onClose={onClose} />;

  const options = [...new Set([city, ...cities, 'any'])];

  return (
    <Sheet title={done ? 'Log something you did' : 'Add a quest'} onClose={onClose}>
      <input
        autoFocus={!preset?.title}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Name, e.g. Tiny tea shop by the station"
        className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
      />
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={`min-h-10 rounded-full border px-3 text-[14px] font-semibold ${
              category === c.id ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1 block text-[14px] text-ink-soft">City</span>
        <select
          value={where}
          onChange={(e) => setWhere(e.target.value)}
          className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none"
        >
          {options.map((c) => (
            <option key={c} value={c}>
              {cityName(c)}
              {c === city ? ' (here)' : ''}
            </option>
          ))}
        </select>
      </label>
      <WithPicker value={who} onChange={setWho} />
      <input
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder="Map link or place to search (optional)"
        className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50"
      />
      <label className="flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} className="h-5 w-5 accent-indigo" />
        I've already done it
      </label>
      <Button className="w-full" disabled={!title.trim()} onClick={() => void save()}>
        {done ? 'Next' : 'Add'}
      </Button>
    </Sheet>
  );
}
