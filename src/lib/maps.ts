import type { Quest } from './trip';

/**
 * A link that opens Google Maps: the pasted map link if there is one, else a geo: search, which
 * Android hands straight to the Maps app (never to a browser, which the guard blocks).
 */
export function mapsHref(q: Pick<Quest, 'mapsUrl' | 'mapsQuery' | 'title' | 'titleJa'>): string {
  if (q.mapsUrl) return q.mapsUrl;
  const query = q.mapsQuery || q.titleJa || q.title;
  return `geo:0,0?q=${encodeURIComponent(query)}`;
}
