import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { Nav } from '../App';
import { Sheet } from '../components/Sheet';
import { Button, Card, Screen, Skeleton } from '../components/ui';
import { db, deleteOmiyage, saveOmiyage, toggleBought } from '../lib/db';
import { OMIYAGE_KINDS, omiyageTotals, yen, type Omiyage, type OmiyageKind } from '../lib/journal';
import { cityName, tripCities } from '../lib/trip';
import { useToday, useTrip } from '../lib/useToday';
import { ask } from '../components/Confirm';

const field = 'min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-indigo/50';

export function OmiyageScreen({ nav }: { nav: Nav }) {
  const list = useLiveQuery(() => db.omiyage.toArray(), []);
  const quests = useLiveQuery(() => db.quests.toArray(), []);
  const [editing, setEditing] = useState<Omiyage | 'new' | null>(null);
  if (!list) return <Screen title="Omiyage"><Skeleton /></Screen>;
  const t = omiyageTotals(list);
  const byPerson = (a: Omiyage, b: Omiyage) => a.person.localeCompare(b.person) || a.addedAt - b.addedAt;
  const open = list.filter((o) => !o.bought).sort(byPerson);
  const bought = list.filter((o) => o.bought).sort((a, b) => (b.boughtAt ?? 0) - (a.boughtAt ?? 0));
  const questTitle = (id?: string) => (id ? quests?.find((q) => q.id === id)?.title : undefined);

  const row = (o: Omiyage) => (
    <li key={o.id} className="flex min-h-16 items-center gap-3 py-2">
      <button
        aria-label={o.bought ? 'Mark as not bought' : 'Mark as bought'}
        onClick={() => void toggleBought(o)}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 ${o.bought ? 'border-matcha bg-matcha text-paper' : 'border-line text-transparent active:bg-line/40'}`}
      >
        <Check size={20} strokeWidth={3} />
      </button>
      <button onClick={() => setEditing(o)} className="min-w-0 flex-1 text-left">
        <span className="block text-[16px] font-semibold">{o.person}</span>
        <span className="block text-[14px] leading-snug text-ink-soft">
          {[o.idea || OMIYAGE_KINDS.find((k) => k.id === o.kind)?.label, o.city && cityName(o.city), questTitle(o.questId) && `at ${questTitle(o.questId)}`]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </button>
      {o.cost ? <span className="shrink-0 text-[15px] tabular-nums text-ink-soft">{yen(o.cost)}</span> : null}
    </li>
  );

  return (
    <Screen title="Omiyage" subtitle={list.length ? `${yen(t.spent)} spent${t.planned ? ` · about ${yen(t.planned)} still to go` : ''}` : 'Who gets what, and what it cost.'}>
      {!list.length && (
        <Card>
          <p className="font-display text-[19px] text-ink">Who would love a little something from Japan?</p>
          <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">Add a person and an idea, even a vague one. Tick it off when it's bought.</p>
        </Card>
      )}
      {open.length > 0 && (
        <Card>
          <h3 className="text-[17px]">To find ({open.length})</h3>
          <ul className="mt-1 divide-y divide-line">{open.map(row)}</ul>
        </Card>
      )}
      {bought.length > 0 && (
        <Card>
          <h3 className="text-[17px]">Bought ({bought.length})</h3>
          <ul className="mt-1 divide-y divide-line">{bought.map(row)}</ul>
        </Card>
      )}
      <button
        aria-label="Add"
        onClick={() => setEditing('new')}
        className="fixed right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-indigo text-paper shadow-lg active:bg-indigo/85"
        style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
      >
        <Plus size={26} />
      </button>
      {editing && <OmiyageSheet o={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} nav={nav} />}
    </Screen>
  );
}

function OmiyageSheet({ o, onClose }: { o?: Omiyage; onClose: () => void; nav: Nav }) {
  const t = useToday();
  const { trip } = useTrip();
  const quests = useLiveQuery(() => db.quests.toArray(), []);
  const [person, setPerson] = useState(o?.person ?? '');
  const [idea, setIdea] = useState(o?.idea ?? '');
  const [kind, setKind] = useState<OmiyageKind>(o?.kind ?? 'snacks');
  const [city, setCity] = useState(o?.city ?? t?.today.city ?? '');
  const here = t?.today.city;
  // Today's city arrives a moment after the sheet opens.
  useEffect(() => {
    if (!o && here && here !== 'any') setCity((c) => c || here);
  }, [o, here]);
  const [cost, setCost] = useState(o?.cost ? String(o.cost) : '');
  const [bought, setBought] = useState(o?.bought ?? false);
  const [questId, setQuestId] = useState(o?.questId ?? '');
  const cities = trip ? tripCities(trip) : [];
  const shops = (quests ?? []).filter((q) => q.city === city && (q.category === 'shops' || q.category === 'food' || q.id === questId));
  const yenValue = Number(cost.replace(/[^\d]/g, ''));

  const save = async () => {
    await saveOmiyage({
      id: o?.id,
      addedAt: o?.addedAt,
      person: person.trim(),
      idea: idea.trim(),
      kind,
      city: city || undefined,
      cost: yenValue || undefined,
      bought,
      questId: questId || undefined,
    });
    onClose();
  };

  return (
    <Sheet title={o ? 'Omiyage' : 'Add omiyage'} onClose={onClose}>
      <input autoFocus={!o} value={person} onChange={(e) => setPerson(e.target.value)} placeholder="For whom" className={field} />
      <input value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Idea, e.g. Yame sencha" className={field} />
      <div className="flex flex-wrap gap-2">
        {OMIYAGE_KINDS.map((k) => (
          <button
            key={k.id}
            onClick={() => setKind(k.id)}
            className={`min-h-10 rounded-full border px-3 text-[14px] font-semibold ${kind === k.id ? 'border-indigo bg-indigo-soft text-indigo' : 'border-line text-ink-soft'}`}
          >
            {k.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <label className="block flex-1">
          <span className="mb-1 block text-[14px] text-ink-soft">City</span>
          <select value={city} onChange={(e) => setCity(e.target.value)} className={field}>
            <option value="">—</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {cityName(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="block w-36">
          <span className="mb-1 block text-[14px] text-ink-soft">Cost (¥)</span>
          <input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="numeric" placeholder="0" className={`${field} tabular-nums`} />
        </label>
      </div>
      {shops.length > 0 && (
        <label className="block">
          <span className="mb-1 block text-[14px] text-ink-soft">Bought at (optional)</span>
          <select value={questId} onChange={(e) => setQuestId(e.target.value)} className={field}>
            <option value="">—</option>
            {shops.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex min-h-12 items-center gap-3 text-[16px]">
        <input type="checkbox" checked={bought} onChange={(e) => setBought(e.target.checked)} className="h-6 w-6 accent-[var(--color-matcha)]" />
        Bought
      </label>
      <div className="flex gap-2">
        {o && (
          <Button
            kind="quiet"
            onClick={() => {
              void ask({ title: `Delete omiyage for ${o.person}?`, action: 'Delete', danger: true }).then(
                (ok) => ok && void deleteOmiyage(o.id).then(onClose),
              );
            }}
          >
            <Trash2 size={18} />
          </Button>
        )}
        <Button className="flex-1" disabled={!person.trim()} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </Sheet>
  );
}
