// Petit programme du site, chez Cloudflare. Il ne répond qu'à une adresse, /api/souvenir : la page du jeu y range la connexion du joueur
// dans un cookie que les scripts ne peuvent pas lire, et la reprend quand le navigateur a effacé le reste (Safari le fait après sept jours sans visite).
// Rien n'est écrit ailleurs ni noté. Toutes les pages et tous les fichiers du site sont servis directement, sans passer par ici.
const NOM = '__Host-ge-souvenir', DUREE = 400 * 86400;
const pose = (v, d) => `${NOM}=${v}; Max-Age=${d}; Path=/; Secure; HttpOnly; SameSite=Strict`;
const rep = (s, o, cookie) => new Response(o ? JSON.stringify(o) : null, { status: s, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(o && { 'content-type': 'application/json' }), ...(cookie && { 'set-cookie': cookie }) } });
// { r : jeton de renouvellement, m : moyen de connexion } bien formé, ou rien
const net = t => {
  try {
    const { r, m } = JSON.parse(t);
    return typeof r === 'string' && /^[\w.~+/=-]{8,600}$/.test(r) ? { r, m: ['google', 'apple', 'mail'].includes(m) ? m : '' } : null;
  } catch {
    return null;
  }
};
const lu = q => {
  const c = (q.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(NOM + '='));
  try {
    return c ? net(decodeURIComponent(c.slice(NOM.length + 1))) : null;
  } catch {
    return null;
  }
};
export default {
  async fetch(q, env) {
    const u = new URL(q.url);
    if (u.pathname !== '/api/souvenir') return env.ASSETS.fetch(q);
    // seule la page du jeu, à cette même adresse, peut demander : un autre site ne peut pas envoyer « x-ge » sans une autorisation que rien ne donne ici
    const o = q.headers.get('origin'), f = q.headers.get('sec-fetch-site');
    if (q.headers.get('x-ge') !== '1' || (o && o !== u.origin) || (f && f !== 'same-origin')) return rep(403);
    if (q.method === 'GET') {
      const s = lu(q);
      return s ? rep(200, s) : rep(204);
    }
    if (q.method === 'PUT') {
      const t = await q.text(), s = t.length <= 800 && net(t);
      return s ? rep(204, null, pose(encodeURIComponent(JSON.stringify(s)), DUREE)) : rep(400);
    }
    if (q.method === 'DELETE') return rep(204, null, pose('', 0));
    return rep(405);
  },
};
