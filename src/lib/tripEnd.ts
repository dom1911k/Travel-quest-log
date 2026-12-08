import { getMeta, setMeta } from './db';
import { Guard } from './guard';
import { tripLastDay } from './home';
import type { Trip } from './trip';

/**
 * Once: the guard's trip end becomes the last itinerary day. Like any looser rule it waits
 * 24 hours while the guard is on. After that it's only changed in Guard rules.
 */
export async function seedTripEnd(trip: Trip): Promise<void> {
  if (await getMeta('tripEndSet', false)) return;
  const end = tripLastDay(trip);
  if (!end) return;
  const r = await Guard.getRules();
  if (!r.rules.tripEnd && !r.ended) await Guard.setRules({ tripEnd: end });
  await setMeta('tripEndSet', true);
}
