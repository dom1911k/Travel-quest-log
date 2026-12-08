import { CheckCircle2, Circle, AlertCircle, Smartphone, Gamepad2 } from 'lucide-react';
import type { Nav } from '../App';
import { Button, Card, Screen } from '../components/ui';
import { Guard, isNative, type GuardStatus, type Profile } from '../lib/guard';
import { permissions, useGuardStatus } from '../lib/useGuardStatus';
import { useRules } from '../lib/useRules';
import { askStrict } from './GuardSettingsScreen';

export function SetupScreen({ nav }: { nav: Nav }) {
  const { status } = useGuardStatus();
  const { r, setR } = useRules();
  const choose = async (profile: Profile) => {
    if (profile === 'strict' && r?.protected && !(await askStrict())) return;
    void Guard.setRules({ profile }).then(setR);
  };
  return (
    <Screen title="Guard setup" subtitle="Five switches in Android settings. Each button takes you straight there; come back with the back gesture." onBack={nav.back}>
      {!isNative && (
        <Card>
          <p className="text-ink-soft">Running in a browser: permissions only exist in the Android app.</p>
        </Card>
      )}
      {r && !r.profileChosen && (
        <Card>
          <h3 className="text-[17px]">Which device is this?</h3>
          <p className="mt-0.5 text-[15px] text-ink-soft">
            The strict device (the Odin) keeps every browser and blocked app closed, with no evening window and no
            emergency pass. Switching back to the phone profile later takes 24 hours.
          </p>
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" onClick={() => void choose('phone')}>
              <Smartphone size={18} /> My phone
            </Button>
            <Button kind="outline" className="flex-1" onClick={() => void choose('strict')}>
              <Gamepad2 size={18} /> Strict device
            </Button>
          </div>
        </Card>
      )}
      {status && <PermissionList status={status} />}
      {status && (!status.accessibility || !status.notificationAccess) && (
      <Card className="bg-indigo-soft/60">
        <h3 className="text-base">If Android says “Restricted setting”</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
          Android blocks accessibility and notification access for apps installed from a download until you allow it once:
          try the switch first, then open <b>App info</b>, tap <b>⋮</b> (top right) and choose <b>Allow restricted settings</b>.
          Then try the switch again.
        </p>
        <Button kind="outline" className="mt-3 w-full" onClick={() => void Guard.openSetting({ kind: 'appInfo' })}>
          Open App info
        </Button>
      </Card>
      )}
      {r?.profileChosen && (
        <p className="px-1 text-[14px] text-ink-soft">
          This device: {r.rules.profile === 'strict' ? 'strict device' : 'phone'}. Change it under Guard rules.
        </p>
      )}
      {status && (
        <p className="px-1 text-[13px] text-ink-faint">
          {status.device} · Android SDK {status.sdk} · app {status.version}
        </p>
      )}
    </Screen>
  );
}

export function PermissionList({ status }: { status: GuardStatus }) {
  return (
    <div className="space-y-3">
      {permissions(status).map((p) => (
        <Card key={p.key}>
          <div className="flex items-start gap-3">
            <div className="pt-0.5">
              {p.ok && !p.warn ? (
                <CheckCircle2 size={24} className="text-matcha" />
              ) : p.warn ? (
                <AlertCircle size={24} className="text-ink-soft" />
              ) : (
                <Circle size={24} className="text-ink-faint" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[17px]">{p.title}</h3>
                {p.optional && <span className="text-[13px] text-ink-faint">optional</span>}
              </div>
              <p className="mt-0.5 text-[14px] leading-snug text-ink-soft">{p.why}</p>
              {p.warn && <p className="mt-2 text-[14px] leading-snug text-ink">{p.warn}</p>}
            </div>
          </div>
          {(!p.ok || p.warn) && (
            <Button kind={p.optional ? 'outline' : 'primary'} className="mt-3 w-full" onClick={() => void Guard.openSetting({ kind: p.key })}>
              {p.ok ? 'Open settings' : 'Turn on'}
            </Button>
          )}
        </Card>
      ))}
    </div>
  );
}
