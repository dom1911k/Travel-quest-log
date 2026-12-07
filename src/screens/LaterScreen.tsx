import type { Tab } from '../App';
import { Card, Screen } from '../components/ui';

const TEXT: Partial<Record<Tab, { title: string; body: string }>> = {
  log: { title: 'Trip log', body: 'Everything you actually did, with notes and photos. Arrives in milestone 3.' },
  omiyage: { title: 'Omiyage', body: 'Who gets what, and what it cost. Arrives in milestone 3.' },
};

export function LaterScreen({ tab }: { tab: Tab }) {
  const t = TEXT[tab] ?? { title: '', body: '' };
  return (
    <Screen title={t.title}>
      <Card>
        <p className="text-[15px] leading-relaxed text-ink-soft">{t.body}</p>
      </Card>
    </Screen>
  );
}
