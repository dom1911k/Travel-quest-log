import { useLiveQuery } from 'dexie-react-hooks';
import { getMeta } from './db';
import type { Shortlists } from './shortlist';

/** Every stay's pick (or skip), live. Undefined while loading. */
export const useShortlists = () => useLiveQuery(() => getMeta<Shortlists>('shortlists', {}), []);
