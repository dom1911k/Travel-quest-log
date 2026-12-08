import { Check } from 'lucide-react';
import type { Nav } from '../App';
import { Screen, Skeleton } from '../components/ui';
import { setMeta } from '../lib/db';
import { cityName, dayInfo, dayKey, tripCities } from '../lib/trip';
import { useTrip } from '../lib/useToday';

export function CityScreen({ nav }: { nav: Nav }) {
  const { trip, override } = useTrip();
  if (!trip || override === undefined) return <Screen title="Current city" onBack={nav.back}><Skeleton /></Screen>;
  const auto = dayInfo(trip, dayKey());

  const choose = async (c: string | null) => {
    await setMeta('cityOverride', c);
    nav.back();
  };

  const Row = ({ on, label, sub, onClick }: { on: boolean; label: string; sub?: string; onClick: () => void }) => (
    <li>
      <button onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-line/40">
        <span className="flex-1">
          <span className="block text-[16px]">{label}</span>
          {sub && <span className="block text-[13px] text-ink-faint">{sub}</span>}
        </span>
        {on && <Check size={20} className="text-indigo" />}
      </button>
    </li>
  );

  return (
    <Screen title="Current city" subtitle="Today and the quest suggestions use this." onBack={nav.back}>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-paper">
        <Row on={!override} label="From the itinerary" sub={`Today: ${auto.label}`} onClick={() => void choose(null)} />
        {tripCities(trip).map((c) => (
          <Row key={c} on={override === c} label={cityName(c)} onClick={() => void choose(c)} />
        ))}
      </ul>
      <p className="px-1 text-[14px] text-ink-faint">A city you pick here stays until you switch back to “From the itinerary”.</p>
    </Screen>
  );
}
