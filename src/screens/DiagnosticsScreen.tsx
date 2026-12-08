import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { Share } from '@capacitor/share';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import type { Nav } from '../App';
import { Button, Card, Screen, SectionTitle } from '../components/ui';
import { Guard, isNative, type Diagnostics } from '../lib/guard';
import { clock, dateTime, minutes, shortClass } from '../lib/format';
import { buildReport, usageName } from '../lib/report';
import { useGuardStatus } from '../lib/useGuardStatus';
import { ask } from '../components/Confirm';

type Range = 'day' | '24h' | '48h';

export function DiagnosticsScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const [range, setRange] = useState<Range>('day');
  const [d, setD] = useState<Diagnostics | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const from = range === 'day' ? undefined : Date.now() - (range === '24h' ? 24 : 48) * 3600_000;
      setD(await Guard.getDiagnostics(from === undefined ? {} : { from }));
    } catch (e) {
      setError(String(e));
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const share = async () => {
    if (!d) return;
    const text = buildReport(d, status);
    if (!isNative) {
      await navigator.clipboard?.writeText(text);
      return;
    }
    try {
      await Share.share({ title: 'Japan Quest diagnostic', text });
    } catch {
      // Very long reports can be too big for a text share: send a file instead.
      const name = `japan-quest-diagnostic-${d.dayKey}.txt`;
      const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: 'Japan Quest diagnostic', files: [uri] });
    }
  };

  const clear = async () => {
    const ok = await ask({
      title: 'Clear the logs?',
      text: 'Deletes the logged media, notification, window and app-error events. Usage events stay (Android keeps those).',
      action: 'Clear logs',
      danger: true,
    });
    if (!ok) return;
    await Guard.clearDiagnostics();
    void load();
  };

  return (
    <Screen
      title="Diagnostics"
      subtitle={d ? `${d.timezone} · from ${dateTime(d.from)}` : 'Loading…'}
      onBack={nav.back}
      right={
        <button onClick={() => void load()} aria-label="Refresh" className="flex h-11 w-11 items-center justify-center rounded-full text-indigo active:bg-indigo-soft">
          <RefreshCw size={22} />
        </button>
      }
    >
      <div className="flex gap-2">
        {(['day', '24h', '48h'] as Range[]).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`min-h-11 flex-1 rounded-xl border text-[14px] font-semibold ${
              range === r ? 'border-indigo bg-indigo text-paper' : 'border-line bg-paper text-ink-soft'
            }`}
          >
            {r === 'day' ? 'Since 04:00' : r === '24h' ? 'Last 24 h' : 'Last 48 h'}
          </button>
        ))}
      </div>

      {error && <Card><p className="text-ink">{error}</p></Card>}

      {d && (
        <>
          {d.meditationPackages.length === 0 && (
            <Card>
              <p className="text-[15px] text-ink-soft">No meditation app selected or installed. Pick them under Settings → Meditation apps.</p>
            </Card>
          )}
          {Object.entries(d.summary).map(([pkg, s]) => (
            <Card key={pkg}>
              <h3 className="text-[18px]">{s.label}</h3>
              <p className="text-[12px] text-ink-faint">{pkg}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[15px]">
                <Stat label="Foreground" ms={s.foregroundMs} />
                <Stat label="Foreground service" ms={s.fgServiceMs} />
                <Stat label="Media playing" ms={s.mediaPlayingMs} />
                <Stat label="Service notification" ms={s.ongoingNotifMs} />
              </dl>
              <div className="mt-3 border-t border-line pt-3 text-[15px]">
                <span className="text-ink-soft">Any signal: </span>
                <b>{minutes(s.anyMs)}</b>
              </div>
            </Card>
          ))}

          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void share()}>Share report</Button>
            <Button kind="outline" onClick={() => void clear()}>Clear logs</Button>
          </div>

          <SectionTitle>Raw signals</SectionTitle>
          <Fold title="App errors (7 days)" count={d.appErrors?.length ?? 0} open={!!d.appErrors?.length}>
            {(d.appErrors ?? []).map((r, i) => (
              <Line key={i} t={dateTime(r.t)}>
                <b className="font-semibold">{r.kind}</b> {r.screen ? `on ${r.screen}: ` : ''}
                {r.message}
                {r.stack && <span className="block whitespace-pre-wrap font-mono text-[11px] text-ink-faint">{r.stack}</span>}
              </Line>
            ))}
          </Fold>
          <Fold title="Service lifecycle" count={d.service.length}>
            {d.service.map((r, i) => <Line key={i} t={dateTime(r.t)}>{r.event}</Line>)}
          </Fold>
          <Fold title="Usage events" count={d.usage.length} open>
            {d.usage.map((r, i) => (
              <Line key={i} t={clock(r.t)}>
                <b className="font-semibold">{r.name}</b> {r.pkg === 'android' ? '' : shortClass(r.pkg, r.cls) || r.pkg}
                {r.pkg !== 'android' && !d.meditationPackages.some((m) => m.pkg === r.pkg) ? ` (${r.pkg})` : ''}
              </Line>
            ))}
          </Fold>
          <Fold title="Media sessions" count={d.media.length} open>
            {d.media.map((r, i) =>
              r.reset ? (
                <Line key={i} t={clock(r.t)}><i>listener (re)connected</i></Line>
              ) : (
                <Line key={i} t={clock(r.t)}>
                  <b className="font-semibold">{r.stateName}</b> {r.pkg}
                  {r.title ? ` · ${r.title}` : ''}
                </Line>
              ),
            )}
          </Fold>
          <Fold title="Notifications" count={d.notifications.length} open>
            {d.notifications.map((r, i) =>
              r.reset ? (
                <Line key={i} t={clock(r.t)}><i>listener (re)connected</i></Line>
              ) : (
                <Line key={i} t={clock(r.t)}>
                  <b className="font-semibold">{r.what}</b> {r.ongoing ? 'ongoing' : 'not ongoing'}
                  {r.fgs ? ' · fg-service' : ''}
                  {r.media ? ' · media' : ''} · {r.category ?? 'no category'} · {r.channel ?? ''}
                </Line>
              ),
            )}
          </Fold>
          <Fold title="Audio playing (any app)" count={d.audio?.length ?? 0} open>
            {(d.audio ?? []).map((r, i) => (
              <Line key={i} t={clock(r.t)}>
                {r.usages.length ? <b className="font-semibold">{r.usages.map(usageName).join(', ')}</b> : 'silence'}
                {r.music ? ' · music active' : ''}
              </Line>
            ))}
          </Fold>
          <Fold title="Windows in front" count={d.windows.length}>
            {[...d.windows].reverse().map((r, i) => (
              <Line key={i} t={clock(r.t)}>
                {r.pkg} {shortClass(r.pkg, r.cls)}
                {r.texts?.length ? <span className="block text-ink-faint">{r.texts.join(' | ')}</span> : null}
              </Line>
            ))}
          </Fold>
        </>
      )}
    </Screen>
  );
}

function Stat({ label, ms }: { label: string; ms: number }) {
  return (
    <div>
      <dt className="text-[13px] text-ink-soft">{label}</dt>
      <dd className={`font-semibold ${ms > 0 ? 'text-ink' : 'text-ink-faint'}`}>{minutes(ms)}</dd>
    </div>
  );
}

function Fold({ title, count, open = false, children }: { title: string; count: number; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group rounded-2xl border border-line bg-paper">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4">
        <span className="flex-1 text-[16px] font-semibold">{title}</span>
        <span className="text-[14px] text-ink-faint">{count}</span>
        <ChevronDown size={18} className="text-ink-faint transition-transform group-open:rotate-180" />
      </summary>
      <div className="max-h-[60vh] overflow-y-auto border-t border-line px-4 py-2">
        {count === 0 ? <p className="py-2 text-[14px] text-ink-faint">Nothing logged.</p> : children}
      </div>
    </details>
  );
}

function Line({ t, children }: { t: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-[13px] leading-snug">
      <span className="shrink-0 tabular-nums text-ink-faint">{t}</span>
      <span className="min-w-0 break-words text-ink">{children}</span>
    </div>
  );
}
