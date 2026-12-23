// Jeu hors ligne. Trois règles :
// 1. au lancement, version.json est demandé au serveur : une version plus récente que la copie gardée est reçue et jouée tout de suite ;
// 2. sans réseau, ou si le serveur tarde, la copie gardée s'ouvre ;
// 3. une copie n'est gardée que complète et vérifiée (SHA-256), et c'est seulement alors que l'ancienne est supprimée.
const V = '1.6.11-d2eae64d21', JEU = '9a441064e2', LEGER = ["./","manifest.webmanifest","polices/barlow-400.woff2","polices/barlow-600.woff2","polices/barlow-condensed-600.woff2","images/accueil-tel.webp","images/aiguilles-720.webp","images/archipel-720.webp","images/dunes-720.webp","images/forges-720.webp","images/icone-180.png","images/icone-192.png","images/icone-48.png","images/interface-720.webp","images/lacs-720.webp","images/nord-720.webp","images/plaine-720.webp","images/rives-720.webp","images/rue-720.webp"];
const PAGE = 'ge-page-' + V, PRE = 'ge-jeu-', ICI = self.registration.scope, URLJEU = new URL('jouer/', ICI).href;
const chemin = u => u.href.slice(ICI.length).split(/[?#]/)[0];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(PAGE);
  await Promise.all(LEGER.map(async f => { const u = new URL(f, ICI).href, r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw Error(f); await c.put(u, r); }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ge-page-') && k !== PAGE) await caches.delete(k);
  const C = await copies();
  if (C.some(c => c.nom === PRE + JEU)) await seule(PRE + JEU);
  await self.clients.claim();
})()));

self.addEventListener('message', e => { if (e.data?.garder) e.waitUntil(garder()); });

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || !u.href.startsWith(ICI)) return;
  const p = chemin(u);
  if (p === 'version.json' || p === 'sw.js') return;
  if (p === 'jouer') return e.respondWith(Response.redirect(URLJEU + u.search, 302));
  if (p === 'jouer/' || p === 'jouer/index.html') return e.respondWith(jeu(e, u));
  if (p === '' || p === 'index.html') return e.respondWith(accueil(e));
  if (q.mode === 'navigate') return;
  e.respondWith(leger(e, u));
});

// copies du jeu présentes sur l'appareil
async function copies() {
  const L = [];
  for (const nom of await caches.keys()) if (nom.startsWith(PRE)) { const r = await (await caches.open(nom)).match(URLJEU); if (r) L.push({ nom, r }); }
  return L;
}
async function seule(nom) { for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== nom) await caches.delete(k); }

// ce que le serveur propose maintenant ; null hors ligne ou s'il tarde
async function enLigne(ms) {
  const a = new AbortController(), t = setTimeout(() => a.abort(), ms);
  try { const r = await fetch(new URL('version.json', ICI), { cache: 'no-store', signal: a.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}
async function ranger(b, v) {
  const s = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', b))));
  if (s !== v.sha256) return false;
  const nom = PRE + v.jeu;
  await (await caches.open(nom)).put(URLJEU, new Response(b, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  await seule(nom);
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ jeu: v.jeu });
  return true;
}
async function jeu(e, u) {
  const C = await copies(), ici = C.find(c => c.nom === PRE + JEU) || C[0];
  if (ici && u.searchParams.has('garde')) return ici.r;
  const v = await enLigne(ici ? 1800 : 12000), bon = v && C.find(c => c.nom === PRE + v.jeu);
  if (bon) return bon.r;
  if (!v && ici) return ici.r;
  try {
    const r = await fetch(URLJEU, { cache: 'no-cache' });
    if (!r.ok) throw Error(r.status);
    if (v) { const k = r.clone(); e.waitUntil(k.arrayBuffer().then(b => ranger(b, v)).catch(() => {})); }
    return r;
  } catch { return ici ? ici.r : new Response(SANS, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }); }
}
// demandé par le jeu une fois ouvert : garde la version du serveur si elle manque, sans la recevoir deux fois quand le navigateur l'a encore
async function garder() {
  const v = await enLigne(12000);
  if (!v || (await copies()).some(c => c.nom === PRE + v.jeu)) return;
  for (const cache of ['force-cache', 'no-cache']) try { const r = await fetch(URLJEU, { cache }); if (r.ok && (await ranger(await r.arrayBuffer(), v))) return; } catch {}
}
// la page d'accueil vient du serveur, et de la copie s'il ne répond pas
async function accueil(e) {
  const c = await caches.open(PAGE), a = new AbortController(), t = setTimeout(() => a.abort(), 4000);
  try { const r = await fetch(ICI, { cache: 'no-cache', signal: a.signal }); if (!r.ok) throw 0; e.waitUntil(c.put(ICI, r.clone())); return r; }
  catch { return (await c.match(ICI)) || Response.error(); } finally { clearTimeout(t); }
}
// images, polices, icônes : la copie d'abord ; hors ligne, une grande image manquante est remplacée par la petite
async function leger(e, u) {
  const c = await caches.open(PAGE), r = await c.match(u.href);
  if (r) return r;
  try { const n = await fetch(e.request); if (n.ok) e.waitUntil(c.put(u.href, n.clone())); return n; }
  catch { return (await c.match(u.href.replace(/\.webp$/, '-720.webp'))) || (await c.match(new URL('images/accueil-tel.webp', ICI).href)) || Response.error(); }
}
const SANS = `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Grand Estuaire</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0d2330;color:#eef2f0;font:17px/1.5 system-ui,sans-serif"><div style="width:min(440px,84vw)"><h1 style="font-size:34px;line-height:1.1;margin:0 0 12px">Pas de connexion</h1><p style="color:#a9bbc2">Le jeu n’est pas encore gardé sur cet appareil. Ouvrez-le une fois avec une connexion : ensuite, il s’en passera.</p><p><a style="display:inline-block;background:#f3b229;color:#1d1503;font-weight:600;text-decoration:none;padding:14px 22px;border-radius:8px" href="">Réessayer</a></p></div>`;
