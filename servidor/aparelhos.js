// Aparelhos ligados agora. Um toca, os outros mostram e comandam, como o "Conectar a um dispositivo".
import { agora, gravar, ler } from "./banco.js";
const ligados = new Map(); // id -> {nome, tipo, res, desde}
export let estado = ler("estado", { ap: null, tocando: false, item: null, pos: 0, em: 0, fila: [], volume: 1 });
const manda = (res, ev, d) => res.write(`event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`);
export const emitir = (ev, d, menos) => { for (const [id, a] of ligados) if (id !== menos) manda(a.res, ev, d); };
export const lista = () => [...ligados].map(([id, a]) => ({ id, nome: a.nome, tipo: a.tipo, ativo: id === estado.ap }));
export function ligar(id, nome, tipo, req, res) {
  ligados.get(id)?.res.end(); res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", connection: "keep-alive" }); res.write("retry: 3000\n\n");
  ligados.set(id, { nome, tipo, res, desde: agora() }); manda(res, "ola", { estado, aparelhos: lista() }); emitir("aparelhos", lista(), id);
  const t = setInterval(() => res.write(": \n\n"), 20_000);
  req.on("close", () => { clearInterval(t); if (ligados.get(id)?.res !== res) return; ligados.delete(id); if (estado.ap === id) { estado = { ...estado, tocando: false }; gravar("estado", estado); emitir("estado", estado); } emitir("aparelhos", lista()); });
}
export function relatar(id, e) { const outro = estado.ap && estado.ap !== id && ligados.has(estado.ap) && e.tocando; if (outro) comandar(estado.ap, { acao: "calar" }); if (!e.tocando && estado.ap && estado.ap !== id && ligados.has(estado.ap)) return; const mudou = estado.item?.id !== e.item?.id || estado.tocando !== e.tocando || estado.ap !== id; estado = { ...e, ap: id, em: agora() }; gravar("estado", estado); emitir("estado", estado, id); if (mudou) emitir("aparelhos", lista()); }
export function comandar(id, c) { const alvo = id || (ligados.has(estado.ap) ? estado.ap : [...ligados.keys()].at(-1)); const a = ligados.get(alvo); if (!a) return null; manda(a.res, "comando", c); return { id: alvo, nome: a.nome }; }
export const pulso = () => ({ ...estado, pos: estado.tocando ? estado.pos + (agora() - estado.em) / 1000 : estado.pos, aparelhos: lista() });
