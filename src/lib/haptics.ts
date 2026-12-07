import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { isNative } from './guard';

/** One light tap. Only for ticking a habit, saving a moment and marking a quest done. */
export function lightTap() {
  if (isNative) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}
