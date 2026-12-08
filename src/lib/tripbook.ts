import frauncesUrl from '@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2?url';
import frauncesItalicUrl from '@fontsource-variable/fraunces/files/fraunces-latin-wght-italic.woff2?url';
import jakartaUrl from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url';
import type { AlbumDay, AlbumPhoto, Chapter, Moment } from './album';
import { cityName, type Collection, type Quest, type Trip } from './trip';

export interface BookData {
  trip: Trip;
  chapters: Chapter[];
  photos: AlbumPhoto[];
  quests: Quest[];
  moments: Moment[];
  collections: Collection[];
}

export interface Fonts {
  serif: string;
  serifItalic: string;
  sans: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const LONG = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const d = (day: string) => new Date(`${day}T12:00`);

/**
 * Where a photo lives inside the book's folder: large ones (cover, a day's big photo) at 1200 px
 * in images/, grid ones at thumbnail size in images/small/. A data URL (browser) stays as it is.
 */
export const bookSrc = (path: string, small = false) =>
  path.startsWith('data:') ? path : `images/${small ? 'small/' : ''}${path.split('/').pop()}`;

/** Per day in the book: one big photo and at most this many small ones. */
export const BOOK_GRID = 8;

/** A day's photos in the book: the big one, up to 8 small ones, and how many stay in the app. */
export function dayPhotos(day: AlbumDay): { hero?: string; grid: string[]; more: number } {
  const hero = day.star ?? day.photos[0]?.path;
  const others = day.photos.map((p) => p.path).filter((p) => p !== hero);
  return { hero, grid: others.slice(0, BOOK_GRID), more: Math.max(0, others.length - BOOK_GRID) };
}

function dayHtml(day: AlbumDay, quests: Quest[], collections: Collection[]): string {
  const { hero, grid: rest, more } = dayPhotos(day);
  const lines = day.entries
    .map((e) => {
      if (e.kind === 'moment') {
        const m = e.moment;
        const link = (m.questId && quests.find((q) => q.id === m.questId)?.title) || (m.collectionId && collections.find((c) => c.id === m.collectionId)?.title);
        if (!m.text && !link) return '';
        return `<p class="cap">${m.text ? esc(m.text) : ''}${link ? `<span class="link">${m.text ? ' · ' : ''}${esc(link)}</span>` : ''}</p>`;
      }
      if (e.kind === 'quest') {
        return `<p class="quest"><b>${esc(e.quest.title)}</b>${e.quest.note ? ` <span class="cap">${esc(e.quest.note)}</span>` : ''}</p>`;
      }
      return '';
    })
    .filter(Boolean)
    .join('');
  if (!hero && !lines) return '';
  return `<section class="day">
<h3>${esc(DAY.format(d(day.day)))}</h3>
${hero ? `<img class="hero" src="${bookSrc(hero)}" alt="">` : ''}
${rest.length ? `<div class="grid">${rest.map((p) => `<img src="${bookSrc(p, true)}" alt="">`).join('')}</div>` : ''}
${more ? `<p class="more">+${more} more in the app</p>` : ''}
${lines ? `<div class="lines">${lines}</div>` : ''}
</section>`;
}

function range(from: string, to: string) {
  return from === to ? SHORT.format(d(from)) : `${SHORT.format(d(from))} – ${SHORT.format(d(to))}`;
}

/**
 * The trip book: a cover, one chapter per stay with its days (one large photo, a small grid,
 * the lines and notes), and the collections at the end. Quiet photo-book layout, A4 when printed.
 */
export function bookHtml(data: BookData, fonts: Fonts): { html: string; large: string[]; small: string[]; title: string } {
  const stays = data.chapters.filter((c) => c.key.startsWith('stay-') && c.days.length);
  const inTrip = data.photos.filter((p) => stays.some((c) => p.day >= c.from && p.day <= c.to));
  const tokyoStar = stays
    .filter((c) => c.city === 'tokyo')
    .flatMap((c) => c.days)
    .find((x) => x.star)?.star;
  const cover = tokyoStar ?? inTrip[0]?.path;
  const it = data.trip.itinerary;
  const dates = it.length ? `${LONG.format(d(it[0].from))} – ${LONG.format(d(it[it.length - 1].to))}` : '';
  const title = 'Japan';

  const chapters = stays
    .map(
      (c) => `<article class="chapter">
<header><h2>${esc(cityName(c.city))}</h2><p class="facts">${esc(range(c.from, c.to))}${c.facts ? ` · ${esc(c.facts)}` : ''}</p></header>
${c.days.map((x) => dayHtml(x, data.quests, data.collections)).join('\n')}
</article>`,
    )
    .join('\n');

  const cols = data.collections
    .map((c) => {
      const ps = data.photos.filter((p) => p.collectionId === c.id);
      if (!ps.length) return '';
      return `<section class="collection">
<h3 class="ctitle">${esc(c.title)}${c.titleJa ? ` <span class="ja">${esc(c.titleJa)}</span>` : ''}</h3>
<p class="why">${esc(c.why)}</p>
<div class="grid labelled">${ps.map((p) => `<figure><img src="${bookSrc(p.path, true)}" alt=""><figcaption>${esc(p.city ? cityName(p.city) : '')}</figcaption></figure>`).join('')}</div>
</section>`;
    })
    .filter(Boolean)
    .join('\n');

  const large = new Set<string>();
  const small = new Set<string>();
  if (cover) large.add(cover);
  for (const c of stays)
    for (const x of c.days) {
      const { hero, grid } = dayPhotos(x);
      if (hero) large.add(hero);
      grid.forEach((p) => small.add(p));
    }
  for (const p of data.photos) if (p.collectionId) small.add(p.path);
  const files = (s: Set<string>) => [...s].filter((p) => !p.startsWith('data:'));

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
@font-face{font-family:Fraunces;src:url(${fonts.serif}) format('woff2');font-weight:100 900;font-style:normal}
@font-face{font-family:Fraunces;src:url(${fonts.serifItalic}) format('woff2');font-weight:100 900;font-style:italic}
@font-face{font-family:Jakarta;src:url(${fonts.sans}) format('woff2');font-weight:200 800}
@page{size:A4;margin:18mm 17mm}
*{box-sizing:border-box}
html{background:#f4efe4}
body{margin:0;font-family:Jakarta,system-ui,sans-serif;font-size:10.5pt;line-height:1.5;color:#22201c;background:#fbf8f1;max-width:186mm;margin:0 auto;padding:10mm 8mm 20mm}
@media print{html,body{background:#fff}body{padding:0;max-width:none}}
h1,h2,.ctitle{font-family:Fraunces,Georgia,serif;font-weight:500;letter-spacing:-0.01em}
.cover{text-align:center;padding:30mm 0 10mm;break-after:page}
.cover h1{font-size:54pt;margin:0;line-height:1}
.cover .dates{margin:6mm 0 0;color:#5b554b;font-size:12pt}
.cover img{display:block;width:100%;max-height:160mm;object-fit:cover;border-radius:1.5mm;margin-top:18mm}
.chapter{break-before:page}
.chapter header{margin:0 0 8mm}
.chapter h2{font-size:34pt;margin:0;line-height:1.05}
.facts{margin:2mm 0 0;color:#5b554b}
.day{break-inside:avoid;margin:0 0 12mm}
.day h3{font-size:8.5pt;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#8a8376;margin:0 0 3mm}
.hero{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:1.2mm}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;margin-top:2mm}
.grid img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:.8mm}
.more{margin:1.5mm 0 0;font-size:8.5pt;color:#8a8376}
.lines{margin-top:3mm}
.lines p{margin:0 0 1.5mm}
.cap{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:12pt}
.link{font-family:Jakarta,system-ui,sans-serif;font-style:normal;font-size:9pt;color:#8a8376}
.quest b{font-weight:600}
.collections{break-before:page}
.collections>h2{font-size:34pt;margin:0 0 8mm}
.collection{break-inside:avoid;margin:0 0 12mm}
.ctitle{font-size:18pt;margin:0}
.ja{font-family:Jakarta,system-ui,sans-serif;font-size:10pt;color:#8a8376}
.why{color:#5b554b;margin:1mm 0 3mm}
figure{margin:0}
figcaption{font-size:8pt;color:#8a8376;margin-top:.8mm}
</style></head>
<body>
<section class="cover"><h1>${esc(title)}</h1><p class="dates">${esc(dates)}</p>${cover ? `<img src="${bookSrc(cover)}" alt="">` : ''}</section>
${chapters}
${cols ? `<section class="collections"><h2>Collections</h2>${cols}</section>` : ''}
</body></html>`;
  return { html, large: files(large), small: files(small), title: `${title} · trip book` };
}

async function dataUri(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** The fonts, inlined so the book (and its zip) look right anywhere. */
export async function bookFonts(): Promise<Fonts> {
  const [serif, serifItalic, sans] = await Promise.all([dataUri(frauncesUrl), dataUri(frauncesItalicUrl), dataUri(jakartaUrl)]);
  return { serif, serifItalic, sans };
}
