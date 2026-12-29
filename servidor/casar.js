// Liga cada item de playlist vindo de fora ao arquivo que está na biblioteca: pelo ISRC ou por título, artista e duração.
import { junto, roda, simples, todos } from "./banco.js";
const nu = (t) => simples(String(t || "").replace(/\s*[\[(][^\])]*(?:feat|ft\.|with|com|remaster|remastered|live|ao vivo|version|vers[aã]o|deluxe|bonus|radio edit|mono|stereo|explicit)[^\])]*[\])]/gi, "").replace(/\s+-\s+(?:\d{4}\s+)?(?:remaster|remastered|ao vivo|live|radio edit|vers[aã]o|single|mono|stereo).*$/i, ""));
export const especial = (t) => (/\b(ao vivo|live|ac[uú]stic[oa]|acoustic|remix|karaoke|instrumental)\b/i.exec(t || "")?.[1] || "").toLowerCase().replace("live", "ao vivo").replace(/^ac.*/, "acustico");
const primeiro = (a) => simples(String(a || "").split(/\s*(?:;|,|\/| feat\.? | ft\.? | & )\s*/i)[0]);
export function indice() {
  const isrc = new Map(), nome = new Map(); for (const f of todos("select id,titulo,artista,artista_album,dur,isrc from faixas where apagada is null")) { if (f.isrc) isrc.set(f.isrc, f.id); for (const a of new Set([primeiro(f.artista), primeiro(f.artista_album)])) { const k = nu(f.titulo) + "|" + a; nome.set(k, [...(nome.get(k) || []), f]); } }
  return (x) => { if (x.isrc && isrc.has(x.isrc)) return isrc.get(x.isrc); const l = (nome.get(nu(x.titulo) + "|" + primeiro(x.artista)) || []).filter((f) => especial(f.titulo) === especial(x.titulo) && (!x.dur || !f.dur || Math.abs(f.dur - x.dur) < 8)); return l.sort((a, b) => Math.abs(a.dur - (x.dur || a.dur)) - Math.abs(b.dur - (x.dur || b.dur)))[0]?.id ?? null; };
}
export function casarTudo() { const acha = indice(); let n = 0; junto(() => { for (const i of todos("select id,titulo,artista,dur,isrc,playlist_id from itens where faixa_id is null and titulo<>''")) { const f = acha(i); if (f) { roda("update itens set faixa_id=? where id=?", f, i.id); if (i.playlist_id === "curtidas-spotify") roda("insert into curtidas values('faixa',?,?) on conflict do nothing", f, Date.now()); n++; } } }); return n; }
