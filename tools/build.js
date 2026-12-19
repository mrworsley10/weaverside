// Builds the static village pages (e.g. /davenham/) from the data in index.html.
// Run:  node tools/build.js [Village ...] [--remote]
// Everything comes from SEED, CLUBS and AREAS in index.html, plus a short intro per
// village from tools/villages.json. Nothing here needs editing when events or clubs change.
// --remote also pulls published events and card photos from Supabase (used by the nightly
// GitHub Action). If Supabase can't be reached it carries on with the built-in data.
// Also writes /villages/ (the list of village pages), /christmas/ and sitemap.xml.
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
vm.runInNewContext(src.slice(dataStart, dataEnd) + ';this.AREAS=AREAS;this.SEED=SEED;this.CLUBS=CLUBS;this.BIZ=BIZ;this.TBC=TBC;this.NOPAGE=NOPAGE;this.ALABEL=ALABEL;', ctx);
const { AREAS, SEED, TBC, NOPAGE, ALABEL } = ctx;
const aName = (a) => (ALABEL && ALABEL[a]) || a;
let CLUBS = ctx.CLUBS.slice(); // + edits, new and hidden clubs from Supabase with --remote
let BIZ = ctx.BIZ.slice();     // + local businesses from Supabase (collection biz) with --remote
const cfg = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'), { window: cfg });
const SB = cfg.WEAVERSIDE_CONFIG;
let EVENTS = SEED.slice(); // + published events from Supabase with --remote
let PHOTOS = {};          // card key -> photo asset id, with --remote
let PHFIT = {};           // card key -> "contain" for logos / square or portrait images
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
const place = (w, a) => { const W = String(w || '').toLowerCase(), A = String(a || '').toLowerCase(); return !A || W.includes(A) || A.includes(W) ? (w || aName(a)) : w + ' · ' + aName(a); };
const CATS = [['Live music', 'i-music', '#c2410c', 'Music'], ['Music', 'i-music', '#c2410c', 'Music'], ['Theatre', 'i-theatre', '#8a2f5f', 'Theatre'], ['Arts', 'i-theatre', '#8a2f5f', 'Arts'], ['Markets', 'i-market', '#a8701a', 'Market'], ['Food & drink', 'i-food', '#c2410c', 'Food'], ['Sport', 'i-sport', '#1f6f80', 'Sport'], ['Walking', 'i-walk', '#4f7a30', 'Walking'], ['Kids', 'i-kids', '#b4541a', 'Kids'], ['Family', 'i-family', '#2b8496', 'Family'], ['Outdoor', 'i-outdoor', '#4f8a3c', 'Outdoors'], ['Learning', 'i-book', '#3d5a80', 'Learn'], ['Social', 'i-chat', '#7a4e3a', 'Social']];
const keyE = (e) => 'e-' + slug(e.id);
const keyC = (c) => 'c-' + slug(c.name + '-' + c.area);
const keyB = (b) => 'b-' + slug(b.name + '-' + b.area);
const photoUrl = (id) => (/^[A-Za-z0-9_-]{8,64}$/.test(id || '') ? `${SB.supabaseUrl}/storage/v1/object/public/ws-photos/${id}` : '');
const logoH = (k) => { const u = photoUrl(PHOTOS[k + '--logo']); return u ? `<img class="blogo" src="${esc(u)}" alt="Logo" loading="lazy">` : ''; };
const art = (tags, k) => {
  const c = CATS.find(([t]) => (tags || []).includes(t)) || ['', 'i-star', '#0f4c5c', "What's on"];
  const ph = photoUrl(PHOTOS[k]);
  if (ph) return `<div class="art ph" role="img" aria-label="Photo" style="--c:#ccc;--c2:${c[2]};background-image:url('${ph}')${PHFIT[k] === 'contain' ? ';background-size:contain;background-color:light-dark(#f4f7f8,#0b1f24)' : ''}"><span class="badge">${ico(c[1])}${c[3]}</span></div>`;
  return `<div class="art" style="--c:${c[2]}">${ico(c[1])}<small>${c[3]}</small></div>`;
};
const hasPage = (a) => !!villages[a];
const placeH = (w, a) => { const W = String(w || '').trim(); if (!hasPage(a)) return esc(place(w, a)); const l = `<a href="/${slug(a)}/">${esc(aName(a))}</a>`; return !W || W.toLowerCase() === String(a).toLowerCase() ? l : esc(W) + ' · ' + l; };
// Christmas page: festive events from mid November to Twelfth Night
const FESTIVE = /christmas|xmas|santa|festive|panto|carol|nativity|christingle|crib service|advent|wreath|grotto|reindeer|yule|bauble|sleigh|light trail|lights switch|winter wonderland/i;
const isFestive = (e) => FESTIVE.test([e.title, e.desc, e.extra].join(' '));
const claimUrl = (c) => '/#club:' + encodeURIComponent(c.name);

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
function eventCard(e, linkArea) {
  const link = okUrl(e.link);
  const time = e.time ? ` · ${esc(t12(e.time))}${e.end ? '–' + esc(t12(e.end)) : ''}` : '';
  return `<article class="ev${photoUrl(PHOTOS[keyE(e)]) ? ' hasph' : ''}">${art(e.tags, keyE(e))}<div class="bd">${logoH(keyE(e))}<div><span class="pill t">${ico('i-clock')}${esc(whenText(e))}${time}</span>${e.price ? `<span class="pill">${ico('i-tag')}${esc(e.price)}</span>` : ''}</div><h3>${esc(e.title)}</h3><div class="ven">${ico('i-pin')}<span>${linkArea ? placeH(e.venue, e.area) : esc(place(e.venue, e.area))}</span></div>
<p style="margin:8px 0">${esc(e.desc)}</p>${e.extra ? `<p style="margin:0 0 8px">${esc(e.extra)}</p>` : ''}
<div class="tags">${(e.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>${link ? `<p style="margin:8px 0 0"><a href="${esc(link)}" target="_blank" rel="noopener">More info</a></p>` : ''}</div></article>`;
}
const okEmail = (v) => (/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(v || '') ? String(v).trim() : '');
const emEnc = (v) => Buffer.from(String(v).split('').reverse().join('')).toString('base64');
function clubCard(c) {
  const link = okUrl(c.link);
  return `<article class="ev club${photoUrl(PHOTOS[keyC(c)]) ? ' hasph' : ''}">${art(c.tags, keyC(c))}<div class="bd">${logoH(keyC(c))}<h3>${esc(c.name)}</h3><div class="when${c.when === TBC ? ' tbc' : ''}">${ico('i-clock')}<span>${esc(c.when)}${c.when === TBC ? ` · <a href="${esc(claimUrl(c))}">Know the times? Tell us</a>` : ''}</span></div><div class="ven">${ico('i-pin')}<span>${esc(place(c.where, c.area))}</span></div><p style="margin:6px 0">${esc(c.who)}</p><div class="tags">${c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>${link || okEmail(c.pemail) ? `<p style="margin:8px 0 0">${[link ? `<a href="${esc(link)}" target="_blank" rel="noopener">Find out more</a>` : '', okEmail(c.pemail) ? `<a href="#" data-em="${esc(emEnc(okEmail(c.pemail)))}">Email the club</a>` : ''].filter(Boolean).join(' · ')}</p>` : ''}<p class="claim">${c.byClub ? `<span class="byc">✓ Listed by the club</span> · <a href="${esc(claimUrl(c))}">Update this listing</a>` : `<a href="${esc(claimUrl(c))}">Run this club? Claim this listing</a>`}</p></div></article>`;
}
function eventLd(e, url) {
  const loc = { '@type': 'Place', name: e.venue || e.area, address: { '@type': 'PostalAddress', addressLocality: e.area, addressRegion: 'Cheshire', addressCountry: 'GB' } };
  const img = photoUrl(PHOTOS[keyE(e)]);
  const pm = String(e.price || '').match(/£\s*(\d+(?:\.\d{1,2})?)/);
  const free = (e.tags || []).includes('Free') || /^free\b/i.test(e.price || '');
  const offers = pm ? { '@type': 'Offer', price: pm[1], priceCurrency: 'GBP', url: okUrl(e.link) || url, availability: 'https://schema.org/InStock' } : free ? { '@type': 'Offer', price: '0', priceCurrency: 'GBP', url: okUrl(e.link) || url, availability: 'https://schema.org/InStock' } : null;
  const base = { image: [img || SITE + '/share-v2.png'], ...(offers ? { offers } : {}), '@context': 'https://schema.org', '@type': 'Event', name: e.title, description: e.desc || e.title, location: loc, eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', url: okUrl(e.link) || url };
  if (e.run) return [{ ...base, startDate: e.run[0], endDate: e.run[1] }];
  return (e.dates || []).filter((d) => d >= todayIso).map((d) => ({ ...base, ...(e.time ? { startDate: d + 'T' + e.time, endDate: d + 'T' + (e.end || e.time) } : { startDate: d }) }));
}

const upcoming = (e) => (e.run ? e.run[1] >= todayIso : (e.dates || []).some((d) => d >= todayIso));
const BCATS = [['Food & drink', 'i-food', '#c2410c', 'Food & drink'], ['Hair & beauty', 'i-star', '#b03a6f', 'Beauty'], ['Health & fitness', 'i-sport', '#4f7a30', 'Health'], ['Kids & family', 'i-kids', '#b4541a', 'Family'], ['Leisure & days out', 'i-outdoor', '#4f8a3c', 'Days out'], ['Makers & crafts', 'i-theatre', '#8a2f5f', 'Makers'], ['Motoring', 'i-pin', '#44546a', 'Motoring'], ['Pets', 'i-family', '#2b8496', 'Pets'], ['Places to stay', 'i-star', '#1f6f80', 'Stay'], ['Professional services', 'i-book', '#3d5a80', 'Services'], ['Shops', 'i-market', '#a8701a', 'Shop'], ['Trades', 'i-tag', '#1f7a8c', 'Trades'], ['Weddings & events', 'i-music', '#9a5b13', 'Events']];
const socClean = (u) => { u = okUrl(u); if (!u) return ''; try { const x = new URL(u); if (/(^|\.)(facebook|instagram)\.com$/i.test(x.hostname)) { const id = x.pathname === '/profile.php' ? x.searchParams.get('id') : ''; return x.origin + x.pathname + (id ? '?id=' + id : ''); } } catch {} return u; };
const bLinks = (b) => { const l = socClean(b.link); const isF = /facebook\.com/i.test(l), isI = /instagram\.com/i.test(l); return { web: isF || isI ? '' : l, fb: socClean(b.fb) || (isF ? l : ''), ig: socClean(b.ig) || (isI ? l : '') }; };
const bW = (b) => { const w = String(b.where || '').trim(), s = slug(w); return !s || /^(northwich|cheshire|northwich-cheshire)$/.test(s) || AREAS.some((a) => slug(a) === s || slug(aName(a)) === s) ? '' : w; };
const waUrl = (b) => { if (!b.wa) return ''; let d = String(b.phone || '').replace(/\D/g, ''); if (/^07\d{9}$/.test(d)) d = '44' + d.slice(1); return /^447\d{9}$/.test(d) ? 'https://wa.me/' + d : ''; };
function bizCard(b) {
  b = { ...b, where: bW(b) };
  const c = BCATS.find((x) => x[0] === b.cat) || ['', 'i-star', '#0f4c5c', 'Local'];
  const L = bLinks(b); const u = '/#business:' + encodeURIComponent(b.name);
  const tel = b.phone ? 'tel:' + String(b.phone).replace(/[^0-9+]/g, '') : '';
  const dq = !b.where ? '' : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([b.name, b.where, /northwich/i.test(b.where) || b.area === 'Northwich town centre' ? 'Northwich' : b.area, 'Cheshire'].join(', '));
  const dirs = [tel ? `<a class="call" href="${esc(tel)}">${ico('i-phone')}${esc(b.phone)}</a>` : '',  L.web ? `<a href="${esc(L.web)}" rel="noopener">${ico('i-globe')}Website</a>` : '', waUrl(b) ? `<a class="soc wa" href="${esc(waUrl(b))}" rel="noopener" aria-label="WhatsApp" title="WhatsApp">${ico('i-wa')}</a>` : '', L.fb ? `<a class="soc fb" href="${esc(L.fb)}" rel="noopener" aria-label="Facebook" title="Facebook">${ico('i-fb')}</a>` : '', L.ig ? `<a class="soc ig" href="${esc(L.ig)}" rel="noopener" aria-label="Instagram" title="Instagram">${ico('i-ig')}</a>` : '', okUrl(b.book) ? `<a href="${esc(okUrl(b.book))}" rel="noopener">${ico('i-clock')}Book</a>` : '', okEmail(b.pemail) ? `<a href="#" data-em="${esc(emEnc(okEmail(b.pemail)))}">${ico('i-mail')}Email</a>` : '', dq ? `<a href="${esc(dq)}" rel="noopener">${ico('i-pin')}Directions</a>` : ''].filter(Boolean);
  const ph = photoUrl(PHOTOS[keyB(b)]);
  const artH = ph ? `<div class="art ph" role="img" aria-label="Photo" style="--c:#ccc;--c2:${c[2]};background-image:url('${ph}')${PHFIT[keyB(b)] === 'contain' ? ';background-size:contain;background-color:light-dark(#f4f7f8,#0b1f24)' : ''}"><span class="badge">${ico(c[1])}${c[3]}</span></div>` : `<div class="art" style="--c:${c[2]}">${ico(c[1])}<small>${c[3]}</small></div>`;
  return `<article class="ev club${ph ? ' hasph' : ''}">${artH}<div class="bd">${logoH(keyB(b))}<h3>${esc(b.name)}</h3><div class="meta" style="margin:2px 0 4px">${esc(bizLabel(b))}${alsoTxt(b) ? `<span class="also"> · also ${esc(alsoTxt(b))}</span>` : ''}</div>${b.regType && b.regNo ? `<div class="badge-ok">✓ ${esc(b.regType)} registered · ${esc(b.regNo)}</div>` : ''}<div class="ven">${ico('i-pin')}<span>${b.cat === 'Trades' && !b.where ? 'Based in ' + esc(aName(b.area)) : (b.where && b.where.toLowerCase() !== String(b.area).toLowerCase() ? esc(b.where) + '<br>' : '') + placeH('', b.area)}</span></div>${coversTxt(b) ? `<div class="meta">Covers: ${esc(coversTxt(b))}</div>` : ''}${b.hours ? `<div class="when hrs">${ico('i-clock')}<span>${esc(b.hours)}</span></div>` : ''}<p style="margin:6px 0">${esc(b.about)}</p>${dirs.length ? `<div class="bact">${dirs.join('')}</div>` : ''}<p class="claim">${b.byBiz ? `<span class="byc">✓ Listed by the business</span> · <a href="${esc(u)}">Update this listing</a>` : `<a href="${esc(u)}">Your business? Update this listing</a>`}</p></div></article>`;
}
const coversTxt = (b) => { const c = Array.isArray(b.covers) ? b.covers : []; return c.includes('All') ? 'All of Northwich and the villages' : c.map(aName).join(', '); };
const covered = (b, a) => b.area === a || (Array.isArray(b.covers) && (b.covers.includes(a) || b.covers.includes('All')));
const TOLD = { 'Drains': 'Drains & gutters', 'Fencing & paving': 'Landscaping, fencing & paving', 'Gardener & landscaper': 'Gardener' };
const tName = (t) => TOLD[t] || t;
const allTrades = (b) => [b.trade, ...(Array.isArray(b.trades) ? b.trades : [])].filter(Boolean).map(tName).filter((t, i, a) => a.indexOf(t) === i);
const allCats = (b) => [b.cat, ...(b.cat !== 'Trades' && Array.isArray(b.cats) ? b.cats : [])].filter((c, i, a) => c && a.indexOf(c) === i);
const alsoTxt = (b) => (b.cat === 'Trades' ? allTrades(b).slice(1).join(', ') : allCats(b).slice(1).join(', '));
const bizLabel = (b) => (b.cat === 'Trades' ? (tName(b.trade) || 'Trades') : b.cat);
const bizIn = (name) => BIZ.filter((b) => b.cat !== 'Trades' && b.area === name).sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
const tradesIn = (name) => BIZ.filter((b) => b.cat === 'Trades' && (b.area === name || (Array.isArray(b.covers) && b.covers.includes(name)))).sort((a, b) => bizLabel(a).localeCompare(bizLabel(b)) || a.name.localeCompare(b.name));
function bizLd(b) {
  b = { ...b, where: bW(b) };
  const o = { '@context': 'https://schema.org', '@type': 'LocalBusiness', name: b.name, description: b.about || undefined, address: { '@type': 'PostalAddress', streetAddress: b.where || undefined, addressLocality: b.area === 'Northwich town centre' ? 'Northwich' : b.area, addressRegion: 'Cheshire', addressCountry: 'GB' } };
  { const LL = bLinks(b); if (LL.web) o.url = LL.web; const same = [LL.fb, LL.ig].filter(Boolean); if (same.length) o.sameAs = same; } if (b.phone) o.telephone = b.phone;
  const img = photoUrl(PHOTOS[keyB(b)]); if (img) o.image = img;
  if (b.cat === 'Trades') { delete o.address.streetAddress; o.areaServed = coversTxt(b) || b.area; }
  return o;
}
const LOGO = `<a class="logo" href="/"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#fff"/><path d="M4 19c4-3 8 3 12 0s8 3 12 0v6H4z" fill="#2b8496"/><path d="M9 17V9l7-4 7 4v8" fill="none" stroke="#0f4c5c" stroke-width="2.4"/></svg>Weaverside</a>`;
const header = (cur) => `<header class="top">
  ${LOGO}
  <nav><a href="/#whats-on">What's on</a><a href="/#clubs">Clubs</a><a href="/#businesses"><span class="nlg">Local businesses</span><span class="nsm">Businesses</span></a><a href="/villages/"${cur ? ' aria-current="page"' : ''}>Villages</a><a href="/#add-yours">Add yours</a></nav>
</header>
<div id="nbar" hidden></div>`;
const FOOTER = `<footer><div class="wrap">Weaverside · weaverside.co.uk · <a href="/villages/" style="color:#d8eef1">Villages</a> · <a href="/whats-on-today/" style="color:#d8eef1">On today</a> · <a href="/northwich-this-weekend/" style="color:#d8eef1">Northwich this weekend</a> · <a href="/free-things-to-do/" style="color:#d8eef1">Free things to do</a> · <a href="/nights-out/" style="color:#d8eef1">Nights out</a> · <a href="/christmas/" style="color:#d8eef1">Christmas events</a> · <a href="/#add" style="color:#d8eef1">Add an event</a> · <a href="/for-clubs/" style="color:#d8eef1">List your club</a> · <a href="/for-businesses/" style="color:#d8eef1">For businesses</a> · <a href="/local-businesses/" style="color:#d8eef1">Local businesses</a> · <a href="/#contact" style="color:#d8eef1">Get in touch</a> · <a href="https://www.facebook.com/share/g/1Mg6BNxGvW/" rel="noopener" style="color:#d8eef1">Join our Facebook group</a><br><small>A free community project by <a href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral" target="_blank" rel="noopener" style="color:#d8eef1">Little Lighthouse Digital</a></small></div></footer>`;
const EXTRA_CSS = `
.vh{background:linear-gradient(var(--sky1),var(--bg));padding:clamp(24px,4vw,48px) max(5vw,16px) 8px}
.vh h1{margin:0 0 10px}.vh p{max-width:70ch;font-size:17px;line-height:1.6;margin:0 0 10px}
.crumb{font-size:14px;margin:0 0 10px}.crumb a{color:inherit}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))}
.grid .pill{white-space:normal;max-width:100%}
.empty{padding:16px;border:2px dashed var(--line);border-radius:14px}
.vl{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));list-style:none;padding:0;margin:0}
.vl a{display:block;height:100%;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:var(--card,#fff);color:inherit;text-decoration:none}
.vl a:hover{border-color:currentColor}.vl b{display:block;font-size:18px;margin-bottom:4px}.vl span{font-size:14px;color:var(--soft)}
.vl p{margin:6px 0 0;font-size:15px;line-height:1.5}
.nearby{margin-top:18px;font-size:15px;line-height:1.8}
.mh{margin:22px 0 10px;font-size:19px}.mh:first-child{margin-top:0}`;
const head = (title, desc, url, ld) => `<!DOCTYPE html>
<html lang="en-GB"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Weaverside"><meta property="og:title" content="${esc(title.replace(/ \| Weaverside$/, ''))}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="https://weaverside.co.uk/share-v2.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>${style}${EXTRA_CSS}
</style>
<script src="/notices.js" defer></script>
<script>document.addEventListener('click',function(e){var p=document.querySelector('.empop');if(p&&!p.contains(e.target)){p.remove();if(!(e.target.closest&&e.target.closest('[data-em]')))return}var a=e.target.closest&&e.target.closest('[data-em]');if(!a)return;e.preventDefault();var m;try{m=atob(a.dataset.em).split('').reverse().join('')}catch(x){return}if(p&&p._a===a)return;if(matchMedia('(pointer:coarse)').matches){location.href='mailto:'+m;return}var u=encodeURIComponent(m),d=document.createElement('div');d.className='empop';d.setAttribute('role','menu');d._a=a;d.innerHTML='<b></b><a role="menuitem" target="_blank" rel="noopener" href="https://mail.google.com/mail/?view=cm&fs=1&to='+u+'">Gmail</a><a role="menuitem" target="_blank" rel="noopener" href="https://outlook.live.com/mail/0/deeplink/compose?to='+u+'">Outlook / Hotmail</a><a role="menuitem" href="mailto:'+m+'">Email app on this computer</a><button type="button" role="menuitem">Copy address</button>';d.firstChild.textContent=m;d.querySelector('button').onclick=function(){var b=this;(navigator.clipboard?navigator.clipboard.writeText(m):Promise.reject()).then(function(){b.textContent='Copied'},function(){b.textContent='Select the address above to copy'})};var r=a.getBoundingClientRect();d.style.top=(r.bottom+scrollY+6)+'px';d.style.left=Math.max(8,Math.min(r.left+scrollX,scrollX+innerWidth-250))+'px';document.body.appendChild(d);d.querySelector('a').focus()});document.addEventListener('keydown',function(e){if(e.key==='Escape'){var p=document.querySelector('.empop');if(p){p.remove();p._a.focus()}}});</script>
</head><body>
${icons}`;
const countsText = (n, c) => `${n ? `${n} upcoming event${n === 1 ? '' : 's'}` : 'No events listed yet, add one'} · ${c ? `${c} club${c === 1 ? '' : 's'}` : 'no clubs listed yet'}`;
const eventsIn = (name) => EVENTS.filter((e) => e.area === name && upcoming(e));
const clubsIn = (name) => CLUBS.filter((c) => c.area === name)
  .sort((a, b) => ((a.when === TBC) - (b.when === TBC)) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

function villagePage(name) {
  const v = villages[name];
  const url = `${SITE}/${slug(name)}/`;
  const start = (e) => (e.run ? e.run[0] : (e.dates || []).find((d) => d >= todayIso)) || '';
  const events = eventsIn(name).sort((a, b) => start(a).localeCompare(start(b)));
  const clubs = clubsIn(name);
  const title = `What's on in ${aName(name)} – events, clubs and groups | Weaverside`;
  const desc = `Events, clubs and things to do in ${aName(name)}, near Northwich: ${events.length} upcoming event${events.length === 1 ? '' : 's'} and ${clubs.length} local club${clubs.length === 1 ? '' : 's'} and groups.`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Villages', item: SITE + '/villages/' }, { '@type': 'ListItem', position: 3, name, item: url }] },
    ...events.flatMap((e) => eventLd(e, url)),
    ...bizIn(name).map(bizLd),
    ...tradesIn(name).map(bizLd),
  ];
  const others = Object.keys(villages).filter((n) => n !== name);
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › <a href="/villages/">Villages</a> › ${esc(aName(name))}</p>
  <h1>What's on in ${esc(aName(name))}</h1>
  ${v.intro.map((p) => `<p>${esc(p)}</p>`).join('\n  ')}
  ${name === 'Northwich town centre' ? '<p class="xmas wk"><a href="/northwich-this-weekend/">What\'s on in town this weekend</a></p>' : ''}
</div></div>
<section class="band"><div class="wrap">
  <h2>Coming up in ${esc(aName(name))}</h2>
  ${events.length ? `<div class="grid">${events.map(eventCard).join('\n')}</div>` : `<p class="empty">Nothing listed in ${esc(aName(name))} right now. Know of something? <a href="/#add">Add an event</a>.</p>`}
  <p style="margin-top:14px"><a href="/#whats-on">See everything on around Northwich</a> · ${events.some(isFestive) ? '<a href="/christmas/">All Christmas events</a> · ' : ''}<a href="/#add">Add a ${esc(aName(name))} event</a></p>
</div></section>
<section class="band"><div class="wrap">
  <h2>Clubs in ${esc(aName(name))}</h2>
  ${clubs.length ? `<div class="grid">${clubs.map(clubCard).join('\n')}</div>` : `<p class="empty">No clubs listed yet.</p>`}
  <p style="margin-top:14px">Run a club in ${esc(aName(name))}? <a href="/#club:area=${encodeURIComponent(name)}">Get it listed free</a>.</p>
</div></section>
<section class="band"><div class="wrap">
  <h2>Local businesses in ${esc(aName(name))}</h2>
  ${bizIn(name).length ? `<div class="grid">${bizIn(name).map(bizCard).join('\n')}</div>` : `<p class="empty">No local businesses listed in ${esc(aName(name))} yet.</p>`}
  <p style="margin-top:14px">Run an independent business in ${esc(aName(name))}? <a href="/#business:area=${encodeURIComponent(name)}">List it free</a> · <a href="/local-businesses/">All local businesses</a></p>
  <h2 style="margin-top:28px">Tradespeople in ${esc(aName(name))}</h2>
  ${tradesIn(name).length ? `<div class="grid">${tradesIn(name).map(bizCard).join('\n')}</div>` : `<p class="empty">No tradespeople based in ${esc(aName(name))} yet.</p>`}
  ${(() => { const n = BIZ.filter((b) => b.cat === 'Trades' && !tradesIn(name).includes(b) && covered(b, name)).length; return n ? `<p class="nearby">Plus ${n} more tradespeople from around Northwich who cover ${esc(aName(name))}: <a href="/local-businesses/#tradespeople">see all tradespeople</a>.</p>` : ''; })()}
  <p style="margin-top:14px">Electrician, plumber, builder or gardener working in ${esc(aName(name))}? <a href="/#business:trade">List your trade free</a> · <a href="/#trades">Find a tradesperson</a></p>
  <p class="nearby"><b>Other villages:</b> ${others.map((n) => `<a href="/${slug(n)}/">${esc(aName(n))}</a>`).join(' · ')}</p>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

function villagesIndex() {
  const url = `${SITE}/villages/`;
  const names = AREAS.filter(hasPage);
  const title = "Northwich and its villages – what's on near you | Weaverside";
  const desc = `Events, clubs and groups in Northwich and ${names.length - 1} nearby villages, from Anderton and Barnton to Davenham, Weaverham and Delamere.`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Villages', item: url }] }];
  const items = names.map((n) => `<li><a href="/${slug(n)}/"><b>${esc(aName(n))}</b><span>${esc(countsText(eventsIn(n).length, clubsIn(n).length))}</span><p>${esc(villages[n].intro[0].split(/(?<=\.)\s/)[0])}</p></a></li>`);
  return `${head(title, desc, url, ld)}
${header(true)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › Villages</p>
  <h1>Northwich and its villages</h1>
  <p>The town centre first, then the villages around it. Pick a place to see what's coming up there, plus the clubs and groups that meet locally. Each page updates every night. Quiet ones are waiting for their first listings: if you know of something, <a href="/#add">add it free</a>.</p>
</div></div>
<section class="band"><div class="wrap">
  <ul class="vl">
  ${items.join('\n  ')}
  </ul>
  <p style="margin-top:14px"><a href="/#whats-on">See everything on around Northwich</a> · <a href="/#add">Add an event</a></p>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

function christmasPage() {
  const url = `${SITE}/christmas/`;
  const yr = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const from = `${yr}-11-15`, to = `${yr + 1}-01-06`;
  const start = (e) => (e.run ? (e.run[0] > todayIso ? e.run[0] : todayIso) : (e.dates || []).find((d) => d >= todayIso)) || '';
  const inSeason = (e) => (e.run ? e.run[0] <= to && e.run[1] >= todayIso : (e.dates || []).some((d) => d >= todayIso && d >= from && d <= to));
  const all = EVENTS.filter((e) => upcoming(e) && inSeason(e) && isFestive(e) && hasPage(e.area))
    .sort((a, b) => start(a).localeCompare(start(b)) || (a.time || '99').localeCompare(b.time || '99'));
  const runs = all.filter((e) => e.run), dated = all.filter((e) => !e.run);
  const places = [...new Set(all.map((e) => e.area))].sort((a, b) => AREAS.indexOf(a) - AREAS.indexOf(b));
  const title = `Christmas events around Northwich ${yr} | Weaverside`;
  const desc = all.length
    ? `${all.length} Christmas events in Northwich and nearby villages: Santa visits, light trails, pantos, carol services, markets and festive workshops.`
    : 'Christmas events in Northwich and nearby villages: Santa visits, light trails, pantos, carol services and markets.';
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Christmas events', item: url }] },
    ...all.flatMap((e) => eventLd(e, url)),
  ];
  const byMonth = {};
  for (const e of dated) { const k = start(e).slice(0, 7); (byMonth[k] = byMonth[k] || []).push(e); }
  const months = Object.keys(byMonth).sort().map((k) => `<h3 class="mh">${esc(fmt(k + '-01', { month: 'long', year: 'numeric' }))}</h3>\n  <div class="grid">${byMonth[k].map((e) => eventCard(e, true)).join('\n')}</div>`);
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › Christmas events</p>
  <h1>Christmas events around Northwich</h1>
  <p>Santa visits, light trails, pantos, carol services, markets and festive workshops in Northwich and the villages around it, gathered in one place and updated every night.</p>
  ${places.length ? `<p class="nearby"><b>Jump to a village:</b> ${places.map((p) => `<a href="/${slug(p)}/">${esc(aName(p))}</a>`).join(' · ')}</p>` : ''}
</div></div>
${runs.length ? `<section class="band"><div class="wrap">
  <h2>On through the season</h2>
  <div class="grid">${runs.map((e) => eventCard(e, true)).join('\n')}</div>
</div></section>` : ''}
<section class="band"><div class="wrap">
  <h2>Dates for your diary</h2>
  ${months.length ? months.join('\n  ') : `<p class="empty">Nothing festive is listed yet. Know of something? <a href="/#add">Add an event</a>.</p>`}
  <p style="margin-top:14px"><a href="/#whats-on">See everything on around Northwich</a> · <a href="/villages/">Browse by village</a> · <a href="/#add">Add a Christmas event</a></p>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

// "This weekend in Northwich": town-centre events from the coming Friday to Sunday (or the rest of this weekend).

// ---- quick pages: today, free, nights out ----
const QUICK = [['/whats-on-today/', 'Today'], ['/northwich-this-weekend/', 'This weekend'], ['/free-things-to-do/', 'Free'], ['/nights-out/', 'Nights out'], ['/christmas/', 'Christmas']];
const quickLinks = (cur) => `<p class="qlinks">${QUICK.map(([u, l]) => u === cur ? `<b>${l}</b>` : `<a href="${u}">${l}</a>`).join(' · ')} · <a href="/#whats-on">Everything</a></p>`;
const isoOfD = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const plusDays = (n) => { const x = new Date(now); x.setDate(x.getDate() + n); return isoOfD(x); };
const dayHead = (d) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
function daySections(list, days) {
  return days.map((d) => [d, list.filter((e) => !e.run && (e.dates || []).includes(d)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))])
    .filter(([, l]) => l.length)
    .map(([d, l]) => `<h3 class="mh">${esc(dayHead(d))}</h3>\n  <div class="grid">${l.map((e) => eventCard({ ...e, dates: [d] }, true)).join('\n')}</div>`);
}
function quickPage({ path: p, title, desc, h1, intro, body, ldEvents }) {
  const url = SITE + p;
  const ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: h1, item: url }] }, ...ldEvents.flatMap((e) => eventLd(e, url))];
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › ${esc(h1)}</p>
  <h1>${esc(h1)}</h1>
  ${intro}
  ${quickLinks(p)}
</div></div>
${body}
<section class="band"><div class="wrap">
  <p>Know of something we've missed? <a href="/#add">Add an event</a>: it's free.</p>
  ${quickLinks(p)}
</div></section>
</main>
${FOOTER}
</body></html>
`;
}
function todayPage() {
  const t = plusDays(0), tm = plusDays(1);
  const dated = EVENTS.filter((e) => !e.run && (e.dates || []).some((d) => d === t || d === tm));
  const runs = EVENTS.filter((e) => e.run && e.run[0] <= t && e.run[1] >= t);
  const secT = daySections(EVENTS, [t]), secM = daySections(EVENTS, [tm]);
  const n = EVENTS.filter((e) => !e.run && (e.dates || []).includes(t)).length;
  const body = `<section class="band"><div class="wrap">
  <h2>Today: ${esc(dayHead(t))}</h2>
  ${secT.length ? secT.join('\n').replace(/<h3 class="mh">[^<]*<\/h3>/, '') : '<p class="empty">Nothing dated is listed for today yet. See what\'s on all season below, or tomorrow\'s events.</p>'}
</div></section>
<section class="band"><div class="wrap">
  <h2>Tomorrow: ${esc(dayHead(tm))}</h2>
  ${secM.length ? secM.join('\n').replace(/<h3 class="mh">[^<]*<\/h3>/, '') : '<p class="empty">Nothing dated is listed for tomorrow yet.</p>'}
</div></section>
${runs.length ? `<section class="band"><div class="wrap">
  <h2>Also on now</h2>
  <p>Light trails, pantos, grottos and other things running for weeks, open today.</p>
  <div class="grid">${runs.map((e) => eventCard(e, true)).join('\n')}</div>
</div></section>` : ''}`;
  return quickPage({ path: '/whats-on-today/', title: "What's on in Northwich today and tonight | Weaverside",
    desc: `${n ? n + ' things' : 'Things'} to do in Northwich and the villages today (${dayHead(t)}) and tonight, plus tomorrow: gigs, family events, markets, shows and more.`,
    h1: "What's on in Northwich today", intro: `<p><b>${esc(dayHead(t))}.</b> Everything we know of that's on today and tonight across Northwich and the villages, plus tomorrow. This page updates every night.</p>`,
    body, ldEvents: [...dated.map((e) => ({ ...e, dates: (e.dates || []).filter((d) => d === t || d === tm) })), ...runs] });
}
function freePage() {
  const days = Array.from({ length: 35 }, (_, i) => plusDays(i));
  const free = EVENTS.filter((e) => (e.tags || []).includes('Free') && upcoming(e));
  const runs = free.filter((e) => e.run && e.run[0] <= days[days.length - 1]);
  const secs = daySections(free, days);
  const dated = free.filter((e) => !e.run && (e.dates || []).some((d) => days.includes(d)));
  const body = `${runs.length ? `<section class="band"><div class="wrap"><h2>Free and on for a while</h2><div class="grid">${runs.map((e) => eventCard(e, true)).join('\n')}</div></div></section>` : ''}
<section class="band"><div class="wrap">
  <h2>Free events, day by day</h2>
  ${secs.length ? secs.join('\n  ') : '<p class="empty">No free events listed for the next few weeks yet.</p>'}
  <p class="nearby">Free days out any time: Marbury Country Park, Anderton Nature Park, Delamere Forest walks and Northwich's riverside paths. Many clubs offer a free first session too: see <a href="/#clubs">clubs and groups</a>.</p>
</div></section>`;
  return quickPage({ path: '/free-things-to-do/', title: 'Free things to do in Northwich | Weaverside',
    desc: `${dated.length + runs.length ? dated.length + runs.length + ' free' : 'Free'} events and things to do in Northwich and the villages over the next few weeks: family days, markets, music and more.`,
    h1: 'Free things to do in Northwich', intro: '<p>Free events coming up in Northwich and the villages over the next five weeks. This page updates every night.</p>',
    body, ldEvents: [...dated.map((e) => ({ ...e, dates: (e.dates || []).filter((d) => days.includes(d)) })), ...runs] });
}
function nightsPage() {
  const days = Array.from({ length: 28 }, (_, i) => plusDays(i));
  const isNight = (e) => !e.run && !(e.tags || []).includes('Markets') && !/carol|lessons|christingle|crib|service|mass\b/i.test(e.title) && ((e.tags || []).includes('Live music') || ((e.time || '') >= '18:30' && !(e.tags || []).includes('Family')));
  const nights = EVENTS.filter((e) => isNight(e) && (e.dates || []).some((d) => days.includes(d)));
  const secs = daySections(nights, days);
  const body = `<section class="band"><div class="wrap">
  <h2>Coming up</h2>
  ${secs.length ? secs.join('\n  ') : '<p class="empty">Nothing listed for the next few weeks yet.</p>'}
</div></section>`;
  return quickPage({ path: '/nights-out/', title: 'Nights out in Northwich: gigs, quizzes and more | Weaverside',
    desc: `${nights.length ? nights.length + ' gigs' : 'Gigs'}, live music, quizzes, comedy and evening events in Northwich and the villages over the next four weeks.`,
    h1: 'Nights out in Northwich', intro: '<p>Gigs, live music, quizzes, workshops and other evening events for grown-ups in Northwich and the villages over the next four weeks. This page updates every night.</p>',
    body, ldEvents: nights.map((e) => ({ ...e, dates: (e.dates || []).filter((d) => days.includes(d)) })) });
}

function weekendPage() {
  const TOWN = 'Northwich town centre';
  const url = `${SITE}/northwich-this-weekend/`;
  const isoOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const dow = now.getDay();
  const from = dow === 5 || dow === 6 || dow === 0 ? new Date(now) : addDays(now, 5 - dow);
  const to = dow === 0 ? new Date(now) : addDays(from, (7 - from.getDay()) % 7);
  const days = []; for (let d = new Date(from); d <= to; d = addDays(d, 1)) days.push(isoOf(d));
  const fi = days[0], ti = days[days.length - 1];
  const town = EVENTS.filter((e) => e.area === TOWN);
  const runs = town.filter((e) => e.run && e.run[0] <= ti && e.run[1] >= fi);
  const byDay = days.map((d) => [d, town.filter((e) => !e.run && (e.dates || []).includes(d)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))]);
  const count = runs.length + new Set(byDay.flatMap(([, l]) => l)).size;
  const range = `${fmt(fi, { weekday: 'long', day: 'numeric', month: 'long' })}${fi === ti ? '' : ' – ' + fmt(ti, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  const title = "What's on in Northwich this weekend | Weaverside";
  const desc = count
    ? `${count} things to do in Northwich town centre this weekend (${range}): markets, live music, shows, family activities and more.`
    : `Things to do in Northwich town centre this weekend (${range}): markets, live music, shows and family activities.`;
  const dayEvents = byDay.flatMap(([d, l]) => l.map((e) => ({ ...e, dates: [d] })));
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Northwich this weekend', item: url }] },
    ...runs.flatMap((e) => eventLd(e, url)), ...dayEvents.flatMap((e) => eventLd(e, url)),
  ];
  // show each event's time for that day only
  const dayCard = (e, d) => eventCard({ ...e, dates: [d] });
  const sections = byDay.filter(([, l]) => l.length).map(([d, l]) => `<h3 class="mh">${esc(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>\n  <div class="grid">${l.map((e) => dayCard(e, d)).join('\n')}</div>`);
  const market = byDay.some(([, l]) => l.some((e) => /artisan market/i.test(e.title)));
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › <a href="/northwich-town-centre/">Northwich town centre</a> › This weekend</p>
  <h1>What's on in Northwich this weekend</h1>
  <p><b>${esc(range)}.</b> Everything we know of that's happening in Northwich town centre this weekend, in one place, so you can plan a trip into town and make a day of it. This page updates every night.</p>
  ${quickLinks('/northwich-this-weekend/')}
  ${market ? '<p>It\'s <b>Artisan Market</b> weekend, so Witton Street and Barons Quay will be full of stalls. A good day to come in.</p>' : ''}
  <p><b>Northwich Market</b> at Barons Quay is open Friday and Saturday 9am to 10pm and Sunday 10am to 5pm, with food, drink and nineteen stalls. <a href="https://northwich.market/visit-us/">Check opening hours</a> (they change over Christmas and New Year).</p>
</div></div>
${runs.length ? `<section class="band"><div class="wrap">
  <h2>On all weekend</h2>
  <div class="grid">${runs.map((e) => eventCard(e)).join('\n')}</div>
</div></section>` : ''}
<section class="band"><div class="wrap">
  <h2>Day by day</h2>
  ${sections.length ? sections.join('\n  ') : `<p class="empty">Nothing dated is listed in town for this weekend yet. Know of something? <a href="/#add">Add an event</a>.</p>`}
  <p class="nearby"><b>Getting here:</b> Northwich station (Mid-Cheshire line between Chester and Manchester) is within walking distance of the town centre, and Barons Quay has over 900 free parking spaces (up to 4 hours), with more car parks around Witton Street.</p>
  <p style="margin-top:14px"><a href="/northwich-town-centre/">Everything coming up in Northwich town centre</a> · <a href="/#whats-on">Events in the villages too</a> · <a href="/#add">Add a Northwich event</a></p>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

function forClubsPage() {
  const url = `${SITE}/for-clubs/`;
  const title = 'List your club free | Weaverside';
  const desc = 'List your club or event on Weaverside for free, update your listing, and get help with a club website or social media from Little Lighthouse Digital.';
  const ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'List your club', item: url }] }];
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › List your club</p>
  <h1>List your club</h1>
  <p>Weaverside is a free what's-on for Northwich and the villages around it: events, regular clubs and groups, and a weekly guide to what's on in town. It's a community project run by <a href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral&amp;utm_campaign=for-clubs">Little Lighthouse Digital</a>, a local web and social media studio. Listing is free and always will be, with no adverts.</p>
</div></div>
<section class="band"><div class="wrap">
  <h2>Get your club listed, free</h2>
  <p><b>Already on Weaverside?</b> Find your club on the <a href="/#clubs">Clubs</a> page and tap <b>Run this club? Claim this listing</b>. Check the details, change anything that's wrong and send it to us. We'll update it, usually within a day.</p>
  <p><b>Not listed yet?</b> <a href="/#club">Add your club</a>. Tell us when you meet, where, who it's for and a link to your website or Facebook page.</p>
  <p><b>Running an event?</b> Open days, fundraisers, concerts, fairs and shows can all go on What's on. <a href="/#add">Add an event</a>: it's free, and it also appears on your village's page and, for town-centre events, on <a href="/northwich-this-weekend/">Northwich this weekend</a>.</p>
  <h3 class="mh">Tips for a great listing</h3>
  <ul>
    <li>Give the day and time you meet (e.g. "Tuesdays 7pm to 9pm, term time"). Listings that say "Times to add" get far less interest.</li>
    <li>Say who it's for in plain words: ages, abilities, whether beginners are welcome, and the cost.</li>
    <li>Add a link people can use to get in touch, even if it's just your Facebook page.</li>
    <li>Got a good photo? <a href="/#contact">Send us a message</a> and we'll add it to your listing.</li>
  </ul>
</div></section>
<section class="band"><div class="wrap">
  <h2>Need a website or help with social media?</h2>
  <p>Lots of local clubs rely on a Facebook page that only members can find, or a website nobody has updated in years. <a href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral&amp;utm_campaign=for-clubs">Little Lighthouse Digital</a>, the team behind Weaverside, builds simple, good-looking websites for local clubs, groups and small businesses, and helps with social media: setting it up, planning posts and keeping it going.</p>
  <ul>
    <li>A clear, mobile-friendly website people can actually find on Google</li>
    <li>Easy for your committee to keep up to date</li>
    <li>Help getting started with Facebook and Instagram, or keeping them going</li>
  </ul>
  <div class="grid2" style="margin:14px 0">
    <div style="border:1px solid var(--line);border-radius:12px;padding:14px 16px"><b style="font-size:18px">Club website from £199</b><p style="margin:6px 0 0">One-off price for up to 3 pages: who you are, when and where you meet, and how to join. Looks great on phones. No hosting fees and no tie-ins: it lives on your own Google account, so it's yours to keep. Bigger sites with a contact form and photo gallery from £349.</p></div>
    <div style="border:1px solid var(--line);border-radius:12px;padding:14px 16px"><b style="font-size:18px">Social media from £149 a month</b><p style="margin:6px 0 0">Posts and reels made for you and posted at the best times. You approve each one with a tap.</p></div>
  </div>
  <p>Our work includes this website and the social media for <a href="https://thedoodleknot.co.uk">The Doodle Knot</a>, a dog grooming boutique on Witton Street.</p>
  <p style="margin-top:14px"><a class="btn" style="display:inline-block;text-decoration:none;margin:0 8px 8px 0" href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral&amp;utm_campaign=for-clubs">Talk to Little Lighthouse Digital</a> <a class="btn alt" style="display:inline-block;text-decoration:none;margin:0 8px 8px 0" href="/#contact">Send us a message</a></p>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

function forBusinessesPage() {
  const url = `${SITE}/for-businesses/`;
  const title = 'For local businesses: get listed free | Weaverside';
  const desc = 'List your independent business or trade on Weaverside for free, keep your listing up to date, and get a website or social media help from Little Lighthouse Digital.';
  const ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'For businesses', item: url }] }];
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › For businesses</p>
  <h1>For local businesses</h1>
  <p>Weaverside is a free guide to Northwich and the villages around it: what's on, local clubs, and independent shops, cafés, services and tradespeople. It's a community project run by <a href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral&amp;utm_campaign=for-businesses">Little Lighthouse Digital</a>, a local web and social media studio. Listing is free and always will be, and we never sell places in the list.</p>
</div></div>
<section class="band"><div class="wrap">
  <h2>Get your business listed, free</h2>
  <p><b>Not listed yet?</b> <a href="/#business">List your business</a> or, if you're a tradesperson, <a href="/#business:trade">list your trade</a> with the areas you cover. We list independent, locally run businesses only: no national chains or franchises. Most listings go live within a day.</p>
  <p><b>Already on Weaverside?</b> Find yourself on the <a href="/local-businesses/">local businesses page</a> and tap <b>Update this listing</b> to add your phone number, opening hours or a better description.</p>
  <p><b>Running an event?</b> Workshops, open days, tastings, charity nights and Christmas events can go on What's on too: <a href="/#add">add an event</a>. Events are the best way to get noticed, as they're shared in our weekend round-ups.</p>
  <h3 class="mh">Tips for a great listing</h3>
  <ul>
    <li>Add a phone number or a link people can use straight away. Listings with a <b>Call</b> button get used.</li>
    <li>Say what you do in plain words, and what makes you different.</li>
    <li>Tradespeople: tick the areas you really cover, and add your Gas Safe, NICEIC or other registration number so it shows on your card.</li>
    <li>Got a good landscape photo of your shop or work? Add it when you <a href="/#business">list your business</a> or update your listing.</li>
  </ul>
</div></section>
<section class="band"><div class="wrap">
  <h2>Want more than a listing?</h2>
  <p>Lots of local businesses rely on a Facebook page or a listing on someone else's site, which makes them hard to find on Google and easy to lose. <a href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral&amp;utm_campaign=for-businesses">Little Lighthouse Digital</a>, the team behind Weaverside, builds simple, good-looking websites for small businesses and tradespeople, and looks after social media for businesses that haven't got time.</p>
  <ul>
    <li>A clear, mobile-friendly website with your services, prices, hours and a way to get in touch</li>
    <li>Set up so people can find you on Google, including Google Maps</li>
    <li>Easy to keep up to date yourself, with no tie-ins</li>
    <li>Regular posts and reels on Facebook and Instagram, made for you</li>
  </ul>
  <div class="grid2" style="margin:14px 0">
    <div style="border:1px solid var(--line);border-radius:12px;padding:14px 16px"><b style="font-size:18px">Website from £199</b><p style="margin:6px 0 0">One-off price for up to 3 pages: what you do, prices or a menu, and how to get in touch. Looks great on phones. No hosting fees and no tie-ins: it lives on your own Google account, so it's yours to keep. Bigger sites with a contact form and photo gallery from £349.</p></div>
    <div style="border:1px solid var(--line);border-radius:12px;padding:14px 16px"><b style="font-size:18px">Social media from £149 a month</b><p style="margin:6px 0 0">Posts and reels made for you and posted at the best times. You approve each one with a tap.</p></div>
  </div>
  <p>Our work includes this website and the social media for <a href="https://thedoodleknot.co.uk">The Doodle Knot</a>, a dog grooming boutique on Witton Street.</p>
  <p>Your free Weaverside listing doesn't depend on any of this: it stays free whether or not you use us.</p>
  <p style="margin-top:14px"><a class="btn" style="display:inline-block;text-decoration:none;margin:0 8px 8px 0" href="https://www.littlelighthousedigital.co.uk/?utm_source=weaverside&amp;utm_medium=referral&amp;utm_campaign=for-businesses">Talk to Little Lighthouse Digital</a> <a class="btn alt" style="display:inline-block;text-decoration:none;margin:0 8px 8px 0" href="/#contact">Send us a message</a></p>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

function bizPage() {
  const url = `${SITE}/local-businesses/`;
  const areas = AREAS.filter((a) => !NOPAGE.includes(a) && bizIn(a).length);
  const title = 'Local businesses in Northwich and the villages | Weaverside';
  const desc = `Independent shops, cafés, tradespeople and services across Northwich and the villages: find an electrician, plumber or builder, or shop local. Free to list.`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Weaverside', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Local businesses', item: url }] }, ...BIZ.map(bizLd)];
  return `${head(title, desc, url, ld)}
${header(false)}
<main>
<div class="vh"><div class="wrap">
  <p class="crumb"><a href="/">Weaverside</a> › Local businesses</p>
  <h1>Local businesses in Northwich and the villages</h1>
  <p>Independent shops, cafés, trades and services, from the town centre to the villages. Every listing is free, and we don't list national chains or run adverts.</p>
  <p><a class="btn alt" style="text-decoration:none;display:inline-block" href="/#business">List your business free</a> &nbsp; <a href="/#businesses">Search and filter</a></p>
  <p class="nearby"><b>Jump to:</b> <a href="#tradespeople">Tradespeople</a> · ${areas.map((a) => `<a href="#${slug(a)}">${esc(aName(a))}</a>`).join(' · ')}</p>
</div></div>
${(() => { const T = BIZ.filter((b) => b.cat === 'Trades'); const kinds = [...new Set(T.flatMap(allTrades))].sort(); return `<section class="band" id="tradespeople"><div class="wrap">
  <h2>Tradespeople</h2>
  <p>Electricians, plumbers, builders, gardeners and more, with the areas they cover. Listings aren't recommendations: always check registrations and get a quote. For gas work, use a Gas Safe registered engineer.</p>
  ${T.length ? kinds.map((k) => `<h3>${esc(k)}</h3><div class="grid">${T.filter((b) => allTrades(b).includes(k)).map(bizCard).join('\n')}</div>`).join('\n') : '<p class="empty">No tradespeople listed yet.</p>'}
  <p style="margin-top:14px"><a class="btn alt" style="text-decoration:none;display:inline-block" href="/#business:trade">List your trade free</a></p>
</div></section>`; })()}
${areas.map((a) => `<section class="band" id="${slug(a)}"><div class="wrap">
  <h2>${esc(aName(a))}</h2>
  <div class="grid">${bizIn(a).map(bizCard).join('\n')}</div>
  <p style="margin-top:14px"><a href="/${slug(a)}/">What's on in ${esc(aName(a))}</a></p>
</div></section>`).join('\n')}
<section class="band"><div class="wrap">
  <div style="border:2px dashed var(--line);border-radius:14px;padding:16px">
    <h2 style="margin-top:0">Run a local business?</h2>
    <p>Get listed free: <a href="/#business">list your business</a> or <a href="/#business:trade">list your trade</a>.</p>
    <p style="margin-bottom:0"><b>No website yet?</b> Little Lighthouse Digital, who run Weaverside, build them for local businesses from £199. <a href="/for-businesses/">See what's included</a>.</p>
  </div>
</div></section>
</main>
${FOOTER}
</body></html>
`;
}

function sitemap() {
  const urls = [SITE + '/', SITE + '/whats-on-today/', SITE + '/free-things-to-do/', SITE + '/nights-out/', SITE + '/northwich-this-weekend/', SITE + '/villages/', SITE + '/christmas/', SITE + '/for-clubs/', SITE + '/for-businesses/', SITE + '/local-businesses/', ...AREAS.filter(hasPage).map((n) => `${SITE}/${slug(n)}/`)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u, i) => `  <url><loc>${u}</loc><changefreq>daily</changefreq></url>`).join('\n')}
</urlset>
`;
}

// ---- published events + photos from Supabase (public, read-only) ----
// Same rules as mergeClubs in index.html: base=<built-in name> edits or hides it; no base = new club.
function mergeClubs(base, docs) {
  const F = ['name', 'area', 'when', 'where', 'who', 'link', 'pemail', 'tags', 'byClub'];
  const out = base.map((c) => ({ ...c })); const at = new Map(out.map((c, i) => [c.name, i]));
  for (const d of docs) {
    const v = {}; for (const k of F) if (d[k] !== undefined) v[k] = d[k];
    if (v.when === '') v.when = TBC; if (!Array.isArray(v.tags)) delete v.tags;
    if (d.base && at.has(d.base)) { const i = at.get(d.base); out[i] = d.hidden ? null : { ...out[i], ...v }; }
    else if (!d.base && !d.hidden && typeof v.name === 'string' && v.name && AREAS.includes(v.area)) out.push({ when: TBC, where: '', who: '', link: '', tags: ['Social'], byClub: true, ...v });
  }
  return out.filter(Boolean);
}

function mergeBiz(base, docs) {
  const F = ['name', 'area', 'cat', 'trade', 'trades', 'cats', 'covers', 'regType', 'regNo', 'where', 'about', 'hours', 'phone', 'pemail', 'link', 'fb', 'ig', 'wa', 'book', 'byBiz'];
  const out = base.map((b) => ({ ...b })); const at = new Map(out.map((b, i) => [b.name, i]));
  for (const d of docs) {
    const v = {}; for (const k of F) if (d[k] !== undefined) v[k] = d[k];
    if (d.base && at.has(d.base)) { const i = at.get(d.base); out[i] = d.hidden ? null : { ...out[i], ...v }; }
    else if (!d.base && !d.hidden && typeof v.name === 'string' && v.name && AREAS.includes(v.area)) out.push({ where: '', about: '', link: '', cat: 'Professional services', byBiz: true, ...v });
  }
  return out.filter(Boolean);
}

async function pullRemote() {
  const get = async (col) => {
    const u = `${SB.supabaseUrl}/rest/v1/ws_docs?collection=eq.${col}&select=id,data&apikey=${encodeURIComponent(SB.supabaseAnonKey)}`;
    const r = await fetch(u, { headers: { apikey: SB.supabaseAnonKey }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${col}: HTTP ${r.status}`);
    return r.json();
  };
  const [ev, ph] = await Promise.all([get('events'), get('photos')]);
  let cl = [];
  try { cl = await get('clubs'); } catch (err) { console.warn('No club changes from Supabase:', err.message); }
  CLUBS = mergeClubs(ctx.CLUBS, cl.map(({ id, data }) => ({ ...data, id })));
  let bz = [];
  try { bz = await get('biz'); } catch (err) { console.warn('No business listings from Supabase:', err.message); }
  BIZ = mergeBiz(ctx.BIZ, bz.map(({ id, data }) => ({ ...data, id })));
  const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const remote = ev.map(({ id, data: e }) => ({
    link: '', price: '', ...e, id,
    tags: Array.isArray(e.tags) ? e.tags.filter((t) => typeof t === 'string') : [],
    dates: Array.isArray(e.dates) ? e.dates.filter(isDate) : undefined,
    run: Array.isArray(e.run) && e.run.length === 2 && e.run.every(isDate) ? e.run : undefined,
  })).filter((e) => typeof e.title === 'string' && e.title && (e.run || (e.dates && e.dates.length)));
  const seen = new Set(SEED.map((e) => e.id));
  EVENTS = SEED.concat(remote.filter((e) => !seen.has(e.id)));
  PHOTOS = {};
  for (const { id, data } of ph) if (data && typeof data.asset === 'string') { PHOTOS[id] = data.asset; if (data.fit === 'contain') PHFIT[id] = 'contain'; }
  console.log(`Supabase: ${remote.length} published events, ${Object.keys(PHOTOS).length} photos`);
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--remote')) {
    try { await pullRemote(); } catch (err) { console.warn('Could not reach Supabase, using built-in data only:', err.message); }
  }
  const only = args.filter((a) => !a.startsWith('--'));
  for (const name of only) if (!villages[name]) throw new Error('No intro in villages.json for: ' + name);
  for (const name of Object.keys(villages)) {
    if (!AREAS.includes(name) || NOPAGE.includes(name)) throw new Error('Unknown area: ' + name);
    if (only.length && !only.includes(name)) continue;
    const dir = path.join(ROOT, slug(name));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), villagePage(name));
    console.log('built', '/' + slug(name) + '/');
  }
  const missing = AREAS.filter((a) => !NOPAGE.includes(a) && !villages[a]);
  if (missing.length) console.warn('No page yet (add an intro to villages.json):', missing.join(', '));
  fs.mkdirSync(path.join(ROOT, 'villages'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'villages', 'index.html'), villagesIndex());
  for (const [dir, fn] of [['whats-on-today', todayPage], ['free-things-to-do', freePage], ['nights-out', nightsPage]]) { fs.mkdirSync(path.join(ROOT, dir), { recursive: true }); fs.writeFileSync(path.join(ROOT, dir, 'index.html'), fn()); }
  fs.mkdirSync(path.join(ROOT, 'northwich-this-weekend'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'northwich-this-weekend', 'index.html'), weekendPage());
  fs.mkdirSync(path.join(ROOT, 'christmas'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'christmas', 'index.html'), christmasPage());
  fs.mkdirSync(path.join(ROOT, 'for-clubs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'for-clubs', 'index.html'), forClubsPage());
  fs.mkdirSync(path.join(ROOT, 'for-businesses'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'for-businesses', 'index.html'), forBusinessesPage());
  fs.mkdirSync(path.join(ROOT, 'local-businesses'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'local-businesses', 'index.html'), bizPage());
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap());
  console.log('built /villages/, /christmas/, /northwich-this-weekend/ and sitemap.xml');
})().catch((err) => { console.error(err); process.exit(1); });
