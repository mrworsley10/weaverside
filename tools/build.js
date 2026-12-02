// Builds the static village pages (e.g. /davenham/) from the data in index.html.
// Run:  node tools/build.js
// Everything comes from SEED, CLUBS and AREAS in index.html, plus a short intro per
// village from tools/villages.json. Nothing here needs editing when events or clubs change.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://weaverside.co.uk';
const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// ---- data from index.html ----
const dataStart = src.indexOf('const AREAS=');
const dataEnd = src.indexOf('const $=');
const ctx = {};
vm.runInNewContext(src.slice(dataStart, dataEnd) + ';this.AREAS=AREAS;this.SEED=SEED;this.CLUBS=CLUBS;this.TBC=TBC;', ctx);
const { AREAS, SEED, CLUBS, TBC } = ctx;
const style = src.match(/<style>([\s\S]*?)<\/style>/)[1];
const icons = src.slice(src.indexOf('<svg width="0"') > -1 ? src.indexOf('<svg width="0"') : src.indexOf('<svg'), src.indexOf('</defs></svg>') + 13);
const villages = JSON.parse(fs.readFileSync(path.join(__dirname, 'villages.json'), 'utf8'));

// ---- helpers (mirror index.html) ----
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
const pd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (s, o) => pd(s).toLocaleDateString('en-GB', o);
const t12 = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? 'am' : 'pm'); };
const okUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');
const ico = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const place = (w, a) => { const W = String(w || '').toLowerCase(), A = String(a || '').toLowerCase(); return !A || W.includes(A) || A.includes(W) ? (w || a) : w + ' · ' + a; };
const CATS = [['Live music', 'i-music', '#c2410c', 'Music'], ['Music', 'i-music', '#c2410c', 'Music'], ['Theatre', 'i-theatre', '#8a2f5f', 'Theatre'], ['Arts', 'i-theatre', '#8a2f5f', 'Arts'], ['Markets', 'i-market', '#a8701a', 'Market'], ['Food & drink', 'i-food', '#c2410c', 'Food'], ['Sport', 'i-sport', '#1f6f80', 'Sport'], ['Walking', 'i-walk', '#4f7a30', 'Walking'], ['Kids', 'i-kids', '#b4541a', 'Kids'], ['Family', 'i-family', '#2b8496', 'Family'], ['Outdoor', 'i-outdoor', '#4f8a3c', 'Outdoors'], ['Learning', 'i-book', '#3d5a80', 'Learn'], ['Social', 'i-chat', '#7a4e3a', 'Social']];
const art = (tags) => { const c = CATS.find(([t]) => (tags || []).includes(t)) || ['', 'i-star', '#0f4c5c', "What's on"]; return `<div class="art" style="--c:${c[2]}">${ico(c[1])}<small>${c[3]}</small></div>`; };
const claimUrl = (c) => 'mailto:littlelighthousedigital@gmail.com?subject=' + encodeURIComponent('Claim listing: ' + c.name) + '&body=' + encodeURIComponent('Hi, I help run ' + c.name + ' (' + c.area + ') and would like to keep its Weaverside listing up to date.\n\nMy role in the club:\nChanges needed (times, venue, contact, photo):\n\nWe would / would not like help with a website for the club.\n');

const now = new Date(); now.setHours(0, 0, 0, 0);
const todayIso = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

function whenText(e) {
  if (e.run) return `${fmt(e.run[0], { day: 'numeric', month: 'short' })} – ${fmt(e.run[1], { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const ds = (e.dates || []).filter((d) => d >= todayIso);
  const consecutive = ds.length > 2 && ds.every((d, i) => i === 0 || (pd(d) - pd(ds[i - 1])) === 864e5);
  if (consecutive) return `${fmt(ds[0], { weekday: 'short', day: 'numeric' })} – ${fmt(ds[ds.length - 1], { weekday: 'short', day: 'numeric', month: 'short' })}`;
  const days = ds.map((d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }));
  return days.length > 3 ? days.slice(0, 3).join(', ') + ` and ${days.length - 3} more` : days.join(', ');
}
function eventCard(e) {
  const link = okUrl(e.link);
  const time = e.time ? ` · ${esc(t12(e.time))}${e.end ? '–' + esc(t12(e.end)) : ''}` : '';
  return `<article class="ev">${art(e.tags)}<div class="bd"><div><span class="pill t">${ico('i-clock')}${esc(whenText(e))}${time}</span>${e.price ? `<span class="pill">${ico('i-tag')}${esc(e.price)}</span>` : ''}</div><h3>${esc(e.title)}</h3><div class="ven">${ico('i-pin')}<span>${esc(place(e.venue, e.area))}</span></div>
<p style="margin:8px 0">${esc(e.desc)}</p>${e.extra ? `<p style="margin:0 0 8px">${esc(e.extra)}</p>` : ''}
<div class="tags">${(e.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>${link ? `<p style="margin:8px 0 0"><a href="${esc(link)}" target="_blank" rel="noopener">More info</a></p>` : ''}</div></article>`;
}
function clubCard(c) {
  const link = okUrl(c.link);
  return `<article class="ev club">${art(c.tags)}<div class="bd"><h3>${esc(c.name)}</h3><div class="when${c.when === TBC ? ' tbc' : ''}">${ico('i-clock')}<span>${esc(c.when)}</span></div><div class="ven">${ico('i-pin')}<span>${esc(place(c.where, c.area))}</span></div><p style="margin:6px 0">${esc(c.who)}</p><div class="tags">${c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>${link ? `<p style="margin:8px 0 0"><a href="${esc(link)}" target="_blank" rel="noopener">Find out more</a></p>` : ''}<p class="claim"><a href="${esc(claimUrl(c))}">Run this club? Claim this listing</a></p></div></article>`;
}
function eventLd(e, url) {
  const loc = { '@type': 'Place', name: e.venue || e.area, address: { '@type': 'PostalAddress', addressLocality: e.area, addressRegion: 'Cheshire', addressCountry: 'GB' } };
  const base = { '@context': 'https://schema.org', '@type': 'Event', name: e.title, description: e.desc || e.title, location: loc, eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', url: okUrl(e.link) || url };
  if (e.run) return [{ ...base, startDate: e.run[0], endDate: e.run[1] }];
  return (e.dates || []).filter((d) => d >= todayIso).map((d) => ({ ...base, ...(e.time ? { startDate: d + 'T' + e.time, endDate: d + 'T' + (e.end || e.time) } : { startDate: d }) }));
}

function villagePage(name) {
  const v = villages[name];
  const url = `${SITE}/${slug(name)}/`;
  const events = SEED.filter((e) => e.area === name && (e.run ? e.run[1] >= todayIso : (e.dates || []).some((d) => d >= todayIso)))
    .sort((a, b) => ((a.run ? a.run[0] : (a.dates || []).find((d) => d >= todayIso)) || '').localeCompare((b.run ? b.run[0] : (b.dates || []).find((d) => d >= todayIso)) || ''));
  const clubs = CLUBS.filter((c) => c.area === name);
  const title = `What's on in ${name} – events, clubs and groups | Weaverside`;
  const desc = `Events, clubs and things to do in ${name}, near Northwich: ${events.length} upcoming event${events.length === 1 ? '' : 's'} and ${clubs.length} local club${clubs.length === 1 ? '' : 's'} and groups.`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name, item: url }] },
    ...events.flatMap((e) => eventLd(e, url)),
  ];
  return `<!DOCTYPE html>
<html lang="en-GB"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Weaverside"><meta property="og:title" content="${esc(`What's on in ${name}`)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>${style}
.vh{background:linear-gradient(var(--sky1),var(--bg));padding:clamp(24px,4vw,48px) max(5vw,16px) 8px}
.vh h1{margin:0 0 10px}.vh p{max-width:70ch;font-size:17px;line-height:1.6;margin:0 0 10px}
.crumb{font-size:14px;margin:0 0 10px}.crumb a{color:inherit}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))}
.grid .pill{white-space:normal;max-width:100%}
.empty{padding:16px;border:2px dashed var(--line);border-radius:14px}
</style>
</head><body>
${icons}
<header class="top">
  <a class="logo" href="/"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#fff"/><path d="M4 19c4-3 8 3 12 0s8 3 12 0v6H4z" fill="#2b8496"/><path d="M9 17V9l7-4 7 4v8" fill="none" stroke="#0f4c5c" stroke-width="2.4"/></svg>Weaverside</a>
  <nav><a href="/#whats-on">What's on</a><a href="/#clubs">Clubs &amp; groups</a><a href="/#add">Add an event</a></nav>
</header>
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › ${esc(name)}</p>
  <h1>What's on in ${esc(name)}</h1>
  ${v.intro.map((p) => `<p>${esc(p)}</p>`).join('\n  ')}
</div></div>
<section class="band"><div class="wrap">
  <h2>Coming up in ${esc(name)}</h2>
  ${events.length ? `<div class="grid">${events.map(eventCard).join('\n')}</div>` : `<p class="empty">Nothing listed in ${esc(name)} right now. Know of something? <a href="/#add">Add an event</a>.</p>`}
  <p style="margin-top:14px"><a href="/#whats-on">See everything on around Northwich</a> · <a href="/#add">Add a ${esc(name)} event</a></p>
</div></section>
<section class="band"><div class="wrap">
  <h2>Clubs and groups in ${esc(name)}</h2>
  ${clubs.length ? `<div class="grid">${clubs.map(clubCard).join('\n')}</div>` : `<p class="empty">No clubs listed yet.</p>`}
  <p style="margin-top:14px">Run a club in ${esc(name)}? <a href="mailto:littlelighthousedigital@gmail.com?subject=${encodeURIComponent('New club for Weaverside: ' + name)}">Get it listed free</a>.</p>
</div></section>
</main>
<footer><div class="wrap">Weaverside · weaverside.co.uk · <a href="/#add" style="color:#d8eef1">Add an event</a><br><small>Website by <a href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral" target="_blank" rel="noopener" style="color:#d8eef1">Little Lighthouse Digital</a></small></div></footer>
</body></html>
`;
}

const only = process.argv.slice(2);
for (const name of Object.keys(villages)) {
  if (only.length && !only.includes(name)) continue;
  if (!AREAS.includes(name)) throw new Error('Unknown area: ' + name);
  const dir = path.join(ROOT, slug(name));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), villagePage(name));
  console.log('built', '/' + slug(name) + '/');
}
