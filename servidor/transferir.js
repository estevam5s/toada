// Transferir para a VPS: a playlist deixa de depender do Spotify e passa a morar aqui, com a ordem e a relação completa.
// O que vem é a lista. O áudio do Spotify não é baixado: cada música toca quando existe o arquivo dela na biblioteca.
import { agora, junto, roda, simples, todos, um } from "./banco.js";
import { Aviso, faixa, playlist } from "./consultas.js";
import { especial, nu, primeiro } from "./casar.js";
import { novoId } from "./midia.js";
import { itensDoSpotify, lendo } from "./spotify.js";

const linhaDe = (id) => { const p = um("select id,spotify_id,origem,transferida from playlists where id=?", id); if (!p) throw new Aviso("Playlist não encontrada.", 404); return p; };
const parado = () => { if (lendo()) throw new Aviso("O Spotify está sendo atualizado agora. Tente de novo em um minuto.", 409); };

export function transferir(id) {
  parado(); const p = linhaDe(id); if (p.transferida) return playlist(id); if (!p.spotify_id) throw new Aviso("Esta playlist já é daqui.");
  if (!um("select count(*) q from itens where playlist_id=?", id).q) throw new Aviso("O Spotify não entregou as músicas desta lista. Isso acontece com playlists de outras pessoas.");
  roda("update playlists set origem=spotify_id,spotify_id=null,spotify_versao=null,transferida=?,mudada=? where id=?", agora(), agora(), id); return playlist(id);
}
/** Volta a acompanhar a lista do Spotify: a próxima atualização regrava o que veio de lá. */
export function voltarASeguir(id) { parado(); const p = linhaDe(id); if (!p.origem) throw new Aviso("Esta playlist não veio do Spotify."); roda("update playlists set spotify_id=origem,origem=null,transferida=null,spotify_versao=null where id=?", id); return playlist(id); }
/** Lê a lista no Spotify e acrescenta só o que ainda não está aqui. Nada é tirado nem trocado de lugar. */
export async function trazerNovas(id) {
  const p = linhaDe(id); if (!p.origem) throw new Aviso("Esta playlist não veio do Spotify."); const l = await itensDoSpotify(p.origem); const ja = new Set(todos("select spotify_uri u from itens where playlist_id=?", id).map((x) => x.u)); let pos = um("select coalesce(max(pos),0) m from itens where playlist_id=?", id).m, n = 0;
  junto(() => { for (const x of l) { if (ja.has(x.uri)) continue; ja.add(x.uri); n++; roda("insert into itens(id,playlist_id,pos,faixa_id,spotify_uri,titulo,artista,album,dur,isrc,imagem,em) values(?,?,?,?,?,?,?,?,?,?,?,?)", novoId(), id, ++pos, x.faixa, x.uri, x.titulo, x.artista, x.album, x.dur, x.isrc, x.imagem, x.em); } if (n) roda("update playlists set mudada=? where id=?", agora(), id); }); return { novas: n };
}

/** Compara nomes de arquivos do computador com as músicas que faltam. Só nomes saem do computador; o envio é decidido depois. */
export function porNome(arquivos, lista) {
  if (!Array.isArray(arquivos) || arquivos.length > 40_000) throw new Aviso("Escolha uma pasta com até 40 mil arquivos.");
  const faltam = todos(`select id,titulo,artista from itens where faixa_id is null and titulo<>''${lista ? " and playlist_id=?" : ""} order by em desc limit 10000`, ...(lista ? [lista] : [])); const porPalavra = new Map();
  arquivos.forEach((c, i) => { const partes = String(c).slice(0, 500).split("/"), base = partes.pop().replace(/\.\w{2,5}$/, ""); const f = { i, base: ` ${nu(base)} `, tudo: ` ${simples(partes.slice(-3).join(" ") + " " + base)} `, so: nu(base.replace(/^\s*(?:\d{1,2}\s*[-.]\s*)?\d{1,3}\s*[-._ ]+\s*/, "")), tipo: especial(base) }; for (const w of new Set(f.base.split(" "))) if (w) porPalavra.has(w) ? porPalavra.get(w).push(f) : porPalavra.set(w, [f]); });
  const vistos = new Map(), usado = new Set(), s = [];
  for (const x of faltam) {
    const t = nu(x.titulo), a = primeiro(x.artista), k = t + "|" + a; if (!t) continue; if (vistos.has(k)) continue; vistos.set(k, 1); const tipo = especial(x.titulo); const raro = t.split(" ").sort((p, q) => (porPalavra.get(p)?.length || 0) - (porPalavra.get(q)?.length || 0))[0];
    const bons = (porPalavra.get(raro) || []).filter((f) => !usado.has(f.i) && f.tipo === tipo && f.base.includes(` ${t} `)).map((f) => ({ f, certo: !!a && f.tudo.includes(` ${a} `) })).filter((y) => y.certo || y.f.so === t).sort((p, q) => q.certo - p.certo || p.f.base.length - q.f.base.length);
    if (bons[0]) { usado.add(bons[0].f.i); s.push({ i: bons[0].f.i, item: x.id, titulo: x.titulo, artista: x.artista, certo: bons[0].certo }); }
  }
  return { faltam: vistos.size, achadas: s };
}
/** Liga à mão uma música da biblioteca a um item que estava sem arquivo, em todas as listas onde ele aparece. */
export function ligar(item, id) { faixa(id); const x = um("select spotify_uri u,titulo t,artista a from itens where id=?", item); if (!x) throw new Aviso("Este item não existe mais.", 404); const r = roda("update itens set faixa_id=? where faixa_id is null and (id=? or (titulo=? and artista=?) or (spotify_uri is not null and spotify_uri<>'spotify:local' and spotify_uri=?))", id, item, x.t, x.a, x.u); return { ligadas: Number(r.changes) }; }
