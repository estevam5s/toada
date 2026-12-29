// Músicas guardadas neste aparelho, para ouvir sem internet. Quem entrega é o sw.js, com trechos, como o servidor faria.
import { app, diz, loja, qt } from "./api.jsx"; import { fonte } from "./tocador.jsx";
const CAIXA = "musicas-1", LISTA = "baixadas", le = () => { try { return JSON.parse(localStorage[LISTA]) || {}; } catch { return {}; } };
export const guardadas = loja({ m: le(), andando: null }); export const serve = "caches" in window && "serviceWorker" in navigator; let parar = false;
const grava = (m) => { localStorage[LISTA] = JSON.stringify(m); guardadas.por({ m }); }; const so = (l) => [...new Map(l.filter((f) => f.classe === "faixa").map((f) => [f.id, f])).values()];
export const todasGuardadas = (l, m = guardadas.ler().m) => { const f = so(l); return f.length > 0 && f.every((x) => m[x.id]); };
export async function guardar(l) {
  if (!serve) return diz("Este navegador não guarda músicas."); if (guardadas.ler().andando) return diz("Já tem uma lista sendo guardada."); const f = so(l).filter((x) => !guardadas.ler().m[x.id]); if (!f.length) return diz("Já está tudo guardado aqui."); parar = false; navigator.storage?.persist?.(); const c = await caches.open(CAIXA); let ok = 0, falhou = 0; guardadas.por({ andando: { feitas: 0, total: f.length } });
  for (const x of f) { if (parar) break; try { const r = await fetch(fonte(x)); if (!r.ok) throw 0; const b = await r.blob(); await c.put(`/api/audio/${x.id}`, new Response(b, { headers: { "content-type": b.type || "audio/mpeg", "content-length": b.size } })); if (x.capa) for (const n of [x.capa, x.capa + "-p"]) fetch(`/api/capa/${n}`).catch(() => {}); fetch(`/api/faixas/${x.id}/letra`).catch(() => {}); grava({ ...guardadas.ler().m, [x.id]: { ...x, item: undefined, uid: undefined, bytes: b.size, guardada: Date.now() } }); ok++; } catch (e) { falhou++; if (e?.name === "QuotaExceededError") { diz("Acabou o espaço que o navegador reserva para o Toada."); break; } } guardadas.por({ andando: { feitas: ok + falhou, total: f.length } }); }
  guardadas.por({ andando: null }); diz(parar ? "Parei. O que já veio ficou guardado." : falhou ? `${qt(ok, "guardada", "guardadas")}, ${qt(falhou, "falhou", "falharam")}` : `${qt(ok, "música guardada", "músicas guardadas")} neste aparelho`);
}
export const pararDeGuardar = () => { parar = true; };
export async function soltar(l) { const c = await caches.open(CAIXA), m = { ...guardadas.ler().m }; for (const f of l) { delete m[f.id]; await c.delete(`/api/audio/${f.id}`); } grava(m); diz("Tirada deste aparelho. Continua na biblioteca."); }
/** Ao sair da conta, nada fica para trás no aparelho. */
export async function limparAparelho() { parar = true; delete localStorage[LISTA]; guardadas.por({ m: {} }); if ("caches" in window) await Promise.all([CAIXA, "dados-1"].map((n) => caches.delete(n))); }
const rede = () => app.por({ semRede: !navigator.onLine }); addEventListener("online", rede); addEventListener("offline", rede); rede();
