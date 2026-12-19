/* Weaverside notice bar: short "good to know" notices at the top of every page.
   Notices live in ws_docs (collection "notices"): {text, link, kind, from, until, added, updated}.
   kind: urgent | travel | info | new. Shown from `from` (optional) to `until` (inclusive).
   The main page calls window.wsNotices(list) from its live data; built pages fetch the list here. */
(function () {
  var RANK = { urgent: 0, travel: 1, info: 2, new: 3 };
  var ICON = { urgent: '⚠️', travel: '🚧', info: 'ℹ️', new: '✨' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { var t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  function okLink(u) { u = String(u || '').trim(); return /^https:\/\//i.test(u) || /^\/[^\/]/.test(u) || /^#[\w:-]/.test(u) ? u : ''; }
  function store(v) { try { if (v == null) return localStorage.getItem('ws-nb') || ''; localStorage.setItem('ws-nb', v); } catch (e) { return ''; } }

  window.wsActiveNotices = function (list) {
    var iso = today();
    return (list || []).filter(function (n) { return n && n.text && (!n.until || n.until >= iso) && (!n.from || n.from <= iso); })
      .sort(function (x, y) { var a = RANK[x.kind], b = RANK[y.kind]; a = a == null ? 2 : a; b = b == null ? 2 : b; return a - b || String(y.added || '').localeCompare(String(x.added || '')); });
  };

  window.wsNotices = function (list) {
    var el = document.getElementById('nbar');
    if (!el) return;
    var a = window.wsActiveNotices(list);
    var sig = a.map(function (n) { return n.id + '@' + (n.updated || n.added || ''); }).join('|');
    if (!a.length || store() === sig) { el.hidden = true; el.innerHTML = ''; return; }
    var i = 0;
    function draw() {
      var n = a[i], k = ICON[n.kind] ? n.kind : 'info', link = okLink(n.link);
      var ext = /^https:/i.test(link) ? ' target="_blank" rel="noopener"' : '';
      el.className = 'nbar nb-' + k;
      el.innerHTML = '<div class="nbin"><span class="nbic" aria-hidden="true">' + ICON[k] + '</span>' +
        '<p class="nbtx">' + (link ? '<a href="' + esc(link) + '"' + ext + '>' + esc(n.text) + ' <span aria-hidden="true">›</span></a>' : esc(n.text)) + '</p>' +
        (a.length > 1 ? '<button type="button" class="nbnext" aria-label="Next notice">' + (i + 1) + ' of ' + a.length + ' ›</button>' : '') +
        '<button type="button" class="nbx" aria-label="Hide notices">✕</button></div>';
      var nx = el.querySelector('.nbnext');
      if (nx) nx.onclick = function () { i = (i + 1) % a.length; draw(); };
      el.querySelector('.nbx').onclick = function () { store(sig); el.hidden = true; };
    }
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Local notices');
    el.hidden = false;
    draw();
  };

  // Built pages: no live data connection, so read the public list directly.
  if (!window.WS_SPA) {
    var go = function () {
      var c = window.WEAVERSIDE_CONFIG || { supabaseUrl: 'https://gviqqwnajwglygwrcwla.supabase.co', supabaseAnonKey: 'sb_publishable_G0tIVFSShm88bctxOeFL1Q_p1xnbIrt' };
      fetch(c.supabaseUrl + '/rest/v1/ws_docs?collection=eq.notices&select=id,data', { headers: { apikey: c.supabaseAnonKey } })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (rows) { window.wsNotices(rows.map(function (r) { var d = r.data || {}; d.id = r.id; return d; })); })
        .catch(function () {});
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})();
