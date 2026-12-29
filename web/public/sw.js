// Guarda a casca do aplicativo, as capas, os últimos dados vistos e as músicas que a pessoa escolheu ter no aparelho.
const C = "toada-2", K = "capas-1", D = "dados-1", M = "musicas-1";
const DADOS = /^\/api\/(eu|inicio|biblioteca|curtidas|generos|podcasts|albuns|artistas|faixas|playlists\/[\w-]+|albuns\/\w+|artistas\/[^/]+|colecao\/[\w-]+|audiolivros\/\w+|faixas\/\w+\/letra)$/;
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.add("/"))); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => ![C, K, D, M].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const corta = async (c, max) => { const k = await c.keys(); for (const x of k.slice(0, Math.max(0, k.length - max))) await c.delete(x); };
const guarda = async (n, r, max) => { const c = await caches.open(n), a = await c.match(r); if (a) return a; const x = await fetch(r); if (x.ok) { await c.put(r, x.clone()); corta(c, max); } return x; };
// música: o que está guardado sai daqui, no trecho pedido; o resto segue para o servidor
async function musica(req, caminho) {
  const a = await (await caches.open(M)).match(caminho); if (!a) return fetch(req); const b = await a.blob(), t = a.headers.get("content-type"), m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || ""); if (!m || (!m[1] && !m[2])) return new Response(b, { headers: { "content-type": t, "content-length": b.size, "accept-ranges": "bytes" } });
  const de = m[1] ? +m[1] : Math.max(0, b.size - +m[2]), ate = m[1] && m[2] ? Math.min(+m[2], b.size - 1) : b.size - 1; if (de > ate) return new Response(null, { status: 416, headers: { "content-range": `bytes */${b.size}` } });
  return new Response(b.slice(de, ate + 1, t), { status: 206, headers: { "content-type": t, "content-length": ate - de + 1, "content-range": `bytes ${de}-${ate}/${b.size}`, "accept-ranges": "bytes" } });
}
// dados: sempre os do servidor; a cópia só aparece quando não há internet
async function dados(req) { const c = await caches.open(D); try { const x = await fetch(req); if (x.ok) { await c.put(req, x.clone()); corta(c, 150); } else if (x.status === 401) await caches.delete(D); return x; } catch (e) { const a = await c.match(req); if (a) return a; throw e; } }
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url), p = u.pathname; if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (p.startsWith("/api/audio/")) return e.respondWith(musica(e.request, p)); if (p.startsWith("/api/capa/")) return e.respondWith(guarda(K, e.request, 1500)); if (p.startsWith("/assets/")) return e.respondWith(guarda(C, e.request, 40));
  if (DADOS.test(p)) return e.respondWith(dados(e.request)); if (p.startsWith("/api/") || p === "/mcp") return;
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const x = r.clone(); e.waitUntil(caches.open(C).then((c) => c.put("/", x))); } return r; }).catch(() => caches.match("/")));
});
