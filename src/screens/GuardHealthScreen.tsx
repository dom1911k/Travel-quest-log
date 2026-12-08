import { CheckCircle2, Circle, CircleAlert, CircleMinus } from 'lucide-react';
import type { Nav } from '../App';
import { Card, Screen, Skeleton } from '../components/ui';
import { Guard } from '../lib/guard';
import type { HealthRow } from '../lib/health';
import { useHealth } from '../lib/useHealth';

function Icon({ r }: { r: HealthRow }) {
  if (r.ok) return <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-matcha" />;
  if (r.level === 'idle') return <CircleMinus size={22} className="mt-0.5 shrink-0 text-ink-faint" />;
  if (r.level === 'recommended') return <Circle size={22} className="mt-0.5 shrink-0 text-ink-faint" />;
  return <CircleAlert size={22} className="mt-0.5 shrink-0 text-kin" />;
}

/** Everything the guard and the reminders depend on, with a Fix button to the right settings page. */
export function GuardHealthScreen({ nav }: { nav: Nav }) {
  const { health } = useHealth();
  return (
    <Screen
      title="Guard health"
      subtitle="Checked every time you open the app. Fix opens the right page in Android settings; come back with the back gesture."
      onBack={nav.back}
    >
      {!health ? (
        <Skeleton blocks={['h-16', 'h-96']} />
      ) : (
        <>
          <p className={`px-1 text-[15px] ${health.amber ? 'text-kin' : 'text-ink-soft'}`}>
            {health.amber
              ? `${health.missing.length} thing${health.missing.length > 1 ? 's need' : ' needs'} a look.`
              : 'All set. Nothing the guard needs is missing.'}
          </p>
          <Card className="py-1">
            <ul className="divide-y divide-line">
              {health.rows.map((r) => (
                <li key={r.key} className="flex items-start gap-3 py-3">
                  <Icon r={r} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-semibold">{r.title}</p>
                    <p className="text-[13px] text-ink-faint">{r.why}</p>
                    <p className={`mt-0.5 text-[14px] ${!r.ok && r.level === 'required' ? 'text-kin' : 'text-ink-soft'}`}>{r.status}</p>
                  </div>
                  {!r.ok && r.level !== 'idle' && (
                    <button
                      onClick={() => void Guard.openSetting({ kind: r.fix })}
                      className="mt-0.5 min-h-11 shrink-0 rounded-xl border border-indigo/40 px-4 text-[15px] font-semibold text-indigo active:bg-indigo-soft"
                    >
                      Fix
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </Screen>
  );
}
