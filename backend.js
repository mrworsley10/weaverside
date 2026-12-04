/* Weaverside ↔ Supabase.
   The site was first built inside Claude, where saving, photos and the importer came from Claude's runtime.
   This file gives the page the same small interfaces (db, user, assets, sample), backed by Supabase instead,
   plus the admin sign-in. Everything lives in tables and a bucket prefixed ws_ / ws-. */
(() => {
const CFG = window.WEAVERSIDE_CONFIG || {};
const ready = !!(window.supabase && CFG.supabaseUrl && CFG.supabaseAnonKey && !/YOUR-/.test(CFG.supabaseUrl));
const sb = ready ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;
const BUCKET = 'ws-photos';
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

/* ---------- auth ---------- */
let adminCache = null;
async function session(){ if (!sb) return null; const { data } = await sb.auth.getSession(); return data.session; }
async function isAdmin(){
  if (adminCache !== null) return adminCache;
  if (!sb || !(await session())) return (adminCache = false);
  const { data, error } = await sb.rpc('ws_is_admin');
  return (adminCache = !error && data === true);
}
if (sb) sb.auth.onAuthStateChange((ev) => {
  // Supabase also fires SIGNED_IN when you return to the tab, so never navigate here: it threw away half-filled forms.
  if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') adminCache = null;
});

/* ---------- db: a tiny document store on one table, ws_docs(collection, id, data) ---------- */
const listeners = {}; // collection -> Set of callbacks
const snap = (rows) => ({ docs: rows.map(r => ({ id: r.id, exists: true, data: () => r.data })), size: rows.length, empty: !rows.length });
async function fetchCol(col){
  const { data, error } = await sb.from('ws_docs').select('id,data').eq('collection', col).order('created_at');
  if (error) throw error;
  return data || [];
}
async function refresh(col){
  const set = listeners[col]; if (!set || !set.size) return;
  try { const rows = await fetchCol(col); for (const l of set) l.next(snap(rows)); }
  catch (e) { for (const l of set) l.error && l.error({ code: 'unavailable', message: String(e.message || e) }); }
}
setInterval(() => { for (const c in listeners) refresh(c); }, 60000);
function docRef(col, id){
  return {
    id, path: col + '/' + id,
    async get(){ const { data } = await sb.from('ws_docs').select('data').eq('collection', col).eq('id', id).maybeSingle(); return { id, exists: !!data, data: () => data?.data }; },
    async set(body){ const { error } = await sb.from('ws_docs').upsert({ collection: col, id, data: body, updated_at: new Date().toISOString() }); if (error) throw { code: 'invalid_argument', message: error.message }; refresh(col); },
    async update(body){
      const { data, error: e1 } = await sb.from('ws_docs').select('data').eq('collection', col).eq('id', id).maybeSingle();
      if (e1 || !data) throw { code: 'invalid_argument', message: 'missing' };
      const { error } = await sb.from('ws_docs').update({ data: { ...data.data, ...body }, updated_at: new Date().toISOString() }).eq('collection', col).eq('id', id);
      if (error) throw { code: 'invalid_argument', message: error.message }; refresh(col);
    },
    async delete(){ const { error } = await sb.from('ws_docs').delete().eq('collection', col).eq('id', id); if (error) throw { code: 'invalid_argument', message: error.message }; refresh(col); },
  };
}
function colRef(col){
  return {
    path: col,
    doc: (id) => docRef(col, id || hex().slice(0, 20)),
    async add(body){
      const id = hex().slice(0, 20);
      const { error } = await sb.from('ws_docs').insert({ collection: col, id, data: body });
      if (error) throw { code: 'invalid_argument', message: error.message };
      refresh(col); return docRef(col, id);
    },
    async get(){ return snap(await fetchCol(col)); },
    onSnapshot(next, error){
      const l = { next, error }; (listeners[col] ||= new Set()).add(l);
      fetchCol(col).then(rows => next(snap(rows))).catch(e => error && error({ code: 'unavailable', message: String(e.message || e) }));
      return () => listeners[col].delete(l);
    },
  };
}
const db = {
  collection: colRef,
  doc: (path) => { const [col, id] = String(path).split('/'); return docRef(col, id); },
};

/* ---------- user ---------- */
const user = {
  async id(){ return (await session())?.user?.id ?? null; },
  async canEdit(){ return isAdmin(); },
  async isOwner(){ return isAdmin(); },
};

/* ---------- photos: public bucket ws-photos, admins upload ---------- */
const photoUrl = (id) => /^[A-Za-z0-9_-]{8,64}$/.test(id) ? `${CFG.supabaseUrl}/storage/v1/object/public/${BUCKET}/${id}` : '';
const assets = {
  async upload(blob, opts = {}){
    const id = hex();
    const { error } = await sb.storage.from(BUCKET).upload(id, blob, { contentType: opts.type || blob.type || 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (error) throw { code: /size|large/i.test(error.message) ? 'too_large' : 'upstream_error', message: error.message };
    return { id, url: photoUrl(id), sizeBytes: blob.size, contentType: opts.type || blob.type };
  },
  async delete(id){ const { error } = await sb.storage.from(BUCKET).remove([id]); if (error) throw { code: 'upstream_error', message: error.message }; return { deleted: true }; },
  async list(){ return { assets: [], usage: {} }; },
};

/* ---------- importer: sends the notice to the "import" Edge Function, which asks Claude ---------- */
async function toBase64(blob){
  let b = blob;
  try { // shrink big photos first
    const bm = await createImageBitmap(blob); const sc = Math.min(1, 1568 / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas'); c.width = Math.round(bm.width * sc); c.height = Math.round(bm.height * sc);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)) || blob;
  } catch {}
  const buf = new Uint8Array(await b.arrayBuffer()); let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { data: btoa(s), type: b.type || 'image/jpeg' };
}
function parseJson(text){
  try { return JSON.parse(text); } catch {}
  const f = text.match(/```(?:json)?\s*([\s\S]*?)```/); if (f) { try { return JSON.parse(f[1]); } catch {} }
  const a = text.indexOf('{'), z = text.lastIndexOf('}'); if (a >= 0 && z > a) { try { return JSON.parse(text.slice(a, z + 1)); } catch {} }
  throw { code: 'invalid_json', message: 'No JSON in reply', text };
}
async function ask(prompt, opts = {}){
  if (!(await isAdmin())) throw { code: 'not_granted', message: 'Admins only' };
  const imgs = opts.images ? Array.from(opts.images) : [];
  const body = { prompt: String(prompt), images: await Promise.all(imgs.slice(0, 1).map(toBase64)) };
  const { data, error } = await sb.functions.invoke('import', { body });
  if (opts.signal?.aborted) throw { code: 'cancelled' };
  if (error) throw { code: /429/.test(String(error.message)) ? 'rate_limited' : 'upstream_error', message: error.message };
  if (!data || typeof data.text !== 'string') throw { code: 'empty_completion', message: 'No answer' };
  return { text: data.text, truncated: !!data.truncated };
}
const sample = Object.assign((p, o) => ask(p, o), {
  json: async (p, o) => parseJson((await ask(p, o)).text),
  limits: async () => ({ maxPromptBytes: 200000, images: { maxCount: 1, maxInputBytes: 20 * 1024 * 1024, mediaTypes: ['image/jpeg', 'image/png', 'image/webp'] } }),
});

/* ---------- what the page sees ---------- */
window.WS = {
  ready, photoUrl, session,
  // Photos sent with a club submission go to pending/ (anyone may add there; only admins can move or delete them).
  async uploadPending(blob){
    if (!sb) throw { code: 'unavailable' };
    const id = 'pending/' + hex();
    const { error } = await sb.storage.from(BUCKET).upload(id, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
    if (error) throw { code: /size|large/i.test(error.message) ? 'too_large' : 'upstream_error', message: error.message };
    return id;
  },
  pendingUrl: (id) => /^pending\/[a-f0-9]{32}$/.test(id || '') ? `${CFG.supabaseUrl}/storage/v1/object/public/${BUCKET}/${id}` : '',
  async removePending(id){ if (sb && /^pending\//.test(id || '')) await sb.storage.from(BUCKET).remove([id]); },
  async signIn(email, password){
    if (!sb) throw new Error('not set up yet');
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  },
  async signOut(){ if (sb) await sb.auth.signOut(); },
};
window.claude = {
  async use(name){
    if (!sb) return null;
    if (name === 'db') return db;
    if (name === 'user') return user;
    if (name === 'assets') return (await isAdmin()) ? assets : null;
    if (name === 'sample') return (await isAdmin()) ? sample : null;
    return null;
  },
};
})();
