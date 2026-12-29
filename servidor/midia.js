// Entrada de arquivos: lê os dados com o ffprobe, tira a capa, mede o volume, guarda e converte quando o aparelho precisa.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync, copyFileSync, utimesSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { CACHE, CAPAS, ENTRADA, MUSICAS, TMP, agora, avisar, junto, roda, simples, todos, um } from "./banco.js";
import { emitir } from "./aparelhos.js";
import { casarTudo } from "./casar.js";

export const FORMATOS = new Set("mp3 flac wav wave m4a m4b mp4 aac alac ogg oga opus aiff aif aifc wma ape wv mka webm weba amr 3gp tta dsf dff mpc ac3 dts au caf spx mp2 ra".split(" "));
export const RESERVA = Number(process.env.RESERVA_GB || 2.5) * 1e9;
export const espaco = () => { const s = statfsSync(MUSICAS); const usado = um("select coalesce(sum(tamanho),0) t from faixas").t; return { livre: s.bavail * s.bsize, disco: s.blocks * s.bsize, usado, cabe: Math.max(0, s.bavail * s.bsize - RESERVA) }; };
export const novoId = () => randomBytes(9).toString("base64url").replace(/[-_]/g, "x");

function executar(cmd, args, { bruto = false, prazo = 600_000, codigo = false } = {}) {
  return new Promise((ok, erro) => {
    const f = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] }); const s = []; let e = "";
    const t = setTimeout(() => f.kill("SIGKILL"), prazo);
    f.stdout.on("data", (d) => s.push(d)); f.stderr.on("data", (d) => (e = (e + d).slice(-60_000)));
    f.on("error", (x) => { clearTimeout(t); erro(x); });
    f.on("close", (c) => { clearTimeout(t); if (c && !codigo) return erro(new Error(e.split("\n").filter(Boolean).slice(-2).join(" ") || `${cmd} saiu com ${c}`)); const b = Buffer.concat(s); ok({ saida: bruto ? b : b.toString(), erro: e }); });
  });
}
const local = (a) => "file:" + a; // impede que um nome de arquivo vire endereço ou opção do ffmpeg
const FF = ["-hide_banner", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file,pipe,crypto,data"];

const resumo = (arq) => new Promise((ok, erro) => { const h = createHash("sha256"); createReadStream(arq).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", erro); });
const limpo = (t, max = 90) => String(t || "").normalize("NFC").replace(/[\/\\:*?"<>|\x00-\x1f]/g, " ").replace(/^\.+|\.+$/g, "").replace(/\s+/g, " ").trim().slice(0, max) || "Sem nome";
const inteiro = (v) => { const n = parseInt(String(v ?? ""), 10); return Number.isFinite(n) ? n : null; };
export const separar = (t) => [...new Set(String(t || "").split(/\s*(?:;|\/(?!DC)|\s(?:feat\.?|ft\.?|featuring|part\.?|com participação de)\s)\s*/i).map((x) => x.replace(/^\(|\)$/g, "").trim()).filter(Boolean))];
export const idAlbum = (artista, album) => (album ? createHash("sha1").update(simples(artista) + "|" + simples(album)).digest("hex").slice(0, 16) : null);

export function indexar(id, d) {
  const nomes = [...separar(d.artista), ...separar(d.artista_album).filter((n) => !/^(v[áa]rios artistas|various artists)$/i.test(n))]; const vistos = new Set();
  roda("delete from faixa_artistas where faixa_id=?", id); let i = 0;
  for (const n of nomes) { const c = simples(n); if (!c || vistos.has(c)) continue; vistos.add(c); roda("insert into faixa_artistas values(?,?,?,?)", id, c, n, i++); roda("insert into artistas(chave,nome) values(?,?) on conflict do nothing", c, n); }
}

async function guardarCapa(origem, args = []) {
  const t = join(TMP, novoId() + ".jpg");
  try {
    await executar("ffmpeg", [...FF, "-y", "-i", local(origem), ...args, "-frames:v", "1", "-vf", "crop='min(iw,ih)':'min(iw,ih)',scale=640:640:flags=lanczos", "-q:v", "3", local(t)], { prazo: 40_000 });
    const h = (await resumo(t)).slice(0, 24), g = join(CAPAS, h + ".jpg"), m = join(CAPAS, h + "-p.jpg");
    if (!existsSync(g)) { copyFileSync(t, g); await executar("ffmpeg", [...FF, "-y", "-i", local(g), "-vf", "scale=192:192:flags=lanczos", "-q:v", "4", local(m)], { prazo: 20_000 }); }
    const { saida } = await executar("ffmpeg", [...FF, "-i", local(g), "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { bruto: true, prazo: 20_000 });
    return { capa: h, cor: escurecer(saida[0], saida[1], saida[2]) };
  } catch { return null; } finally { rmSync(t, { force: true }); }
}
// cor de fundo das telas: a média da capa, com um pouco mais de saturação e nunca clara demais para o texto branco
function escurecer(r, g, b) { const m = (r + g + b) / 3; let c = [r, g, b].map((x) => Math.max(0, Math.min(255, m + (x - m) * 1.7))); const l = 0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2]; const k = l > 105 ? 105 / l : l < 38 ? 38 / Math.max(l, 6) : 1; return "#" + c.map((x) => Math.round(Math.min(200, x * k)).toString(16).padStart(2, "0")).join(""); }
export async function capaDeImagem(arquivo) { const c = await guardarCapa(arquivo); if (!c) throw new Error("Esta imagem não pôde ser lida."); return c; }

async function examinar(arq) {
  const { saida } = await executar("ffprobe", ["-v", "error", "-protocol_whitelist", "file,pipe,crypto,data", "-show_format", "-show_streams", "-of", "json", local(arq)], { prazo: 40_000 });
  const j = JSON.parse(saida), a = j.streams?.find((s) => s.codec_type === "audio"); if (!a) throw new Error("não há áudio neste arquivo");
  const g = {}; for (const f of [a.tags, j.format?.tags]) for (const [k, v] of Object.entries(f || {})) g[k.toLowerCase().replace(/[\s_-]/g, "")] ??= String(v).trim();
  const pega = (...k) => k.map((x) => g[x]).find(Boolean) || "";
  const letra = Object.entries(g).find(([k]) => /^(unsynced)?lyrics|^uslt/.test(k))?.[1] || "";
  return { capaDentro: j.streams.some((s) => s.codec_type === "video"), codec: a.codec_name, bitrate: inteiro(a.bit_rate) || inteiro(j.format.bit_rate), hz: inteiro(a.sample_rate), bits: inteiro(a.bits_per_raw_sample) || inteiro(a.bits_per_sample) || null, canais: a.channels, dur: Number(j.format.duration || a.duration || 0),
    titulo: pega("title"), artista: pega("artist", "performer"), album: pega("album"), artista_album: pega("albumartist"), ano: inteiro(pega("originalyear", "date", "year", "tdrc").match(/\d{4}/)?.[0]), genero: pega("genre"), n: inteiro(pega("track", "tracknumber")), disco: inteiro(pega("disc", "discnumber")), compositor: pega("composer"), isrc: pega("isrc", "tsrc").replace(/[^A-Z0-9]/gi, "").toUpperCase() || null, bpm: inteiro(pega("tbpm", "bpm")), letra };
}
// sem etiquetas, o nome do arquivo costuma dizer: "03 - Artista - Música" ou pasta/Artista/Álbum
function peloNome(nome, pasta) {
  const b = basename(nome, extname(nome)).replace(/_/g, " ").replace(/\s*[\[(](?:official|oficial|audio|áudio|v[ií]deo|lyrics?|letra|hd|4k|\d+ ?kbps)[^\])]*[\])]/gi, "").trim();
  const m = /^(?:(\d{1,3})\s*[.\-]\s*|(\d{2})\s+)?(.*)$/.exec(b); const n = inteiro(m[1] || m[2]); const partes = m[3].split(/\s+-\s+/); const dirs = (pasta || "").split("/").filter(Boolean);
  if (partes.length >= 2) return { n, artista: partes[0], titulo: partes.slice(1).join(" - "), album: dirs.at(-1) && simples(dirs.at(-1)) !== simples(partes[0]) ? dirs.at(-1) : "" };
  return { n, titulo: m[3] || b, artista: dirs.length >= 2 ? dirs.at(-2) : dirs.length === 1 ? dirs[0] : "", album: dirs.length >= 2 ? dirs.at(-1) : "" };
}

export async function importar(arq, nomeOriginal, pasta = "") {
  const ext = extname(nomeOriginal).slice(1).toLowerCase(); if (!FORMATOS.has(ext)) throw new Error(`O formato .${ext || "?"} não é de áudio.`);
  const hash = await resumo(arq); const ja = um("select id,titulo,apagada from faixas where hash=?", hash);
  if (ja) { rmSync(arq, { force: true }); if (ja.apagada) roda("update faixas set apagada=null where id=?", ja.id); return { id: ja.id, titulo: ja.titulo, repetida: !ja.apagada }; }
  let d; try { d = await examinar(arq); } catch (e) { rmSync(arq, { force: true }); throw new Error(/não há áudio/.test(e.message) ? "O arquivo não tem áudio." : "O arquivo está corrompido ou incompleto."); }
  const pn = peloNome(nomeOriginal, pasta); for (const k of ["titulo", "artista", "album", "n"]) d[k] ||= pn[k]; d.titulo ||= "Sem título"; d.artista ||= "Artista desconhecido"; d.artista_album ||= separar(d.artista)[0] || d.artista;
  const tipo = ext === "m4b" || /audiobook|audiolivro|audio livro/i.test(d.genero) ? "audiolivro" : "musica";
  let c = d.capaDentro ? await guardarCapa(arq, ["-map", "0:v:0"]) : null;
  c ||= d.album ? um("select capa,cor from faixas where album_id=? and capa is not null", idAlbum(d.artista_album, d.album)) : null;
  const id = novoId(); let rel = join(limpo(d.artista_album), limpo(d.album || "Avulsas"), `${d.disco > 1 ? d.disco + "-" : ""}${d.n ? String(d.n).padStart(2, "0") + " " : ""}${limpo(d.titulo)}.${ext}`);
  if (existsSync(join(MUSICAS, rel))) rel = rel.replace(/(\.\w+)$/, ` ${id.slice(0, 5)}$1`);
  mkdirSync(dirname(join(MUSICAS, rel)), { recursive: true }); const destino = join(MUSICAS, rel);
  try { renameSync(arq, destino); } catch { copyFileSync(arq, destino); rmSync(arq, { force: true }); }
  const sinc = /^\s*\[\d+:\d/m.test(d.letra);
  junto(() => {
    roda(`insert into faixas(id,arquivo,hash,tamanho,formato,codec,bitrate,hz,bits,canais,dur,titulo,artista,album,artista_album,album_id,ano,genero,n,disco,compositor,isrc,bpm,letra,letra_sinc,capa,cor,tipo,busca,criada) values(${Array(30).fill("?").join()})`,
      id, rel, hash, statSync(destino).size, ext, d.codec, d.bitrate, d.hz, d.bits, d.canais ?? null, d.dur, d.titulo, d.artista, d.album, d.artista_album, idAlbum(d.artista_album, d.album), d.ano, d.genero, d.n, d.disco, d.compositor, d.isrc, d.bpm, sinc ? null : d.letra || null, sinc ? d.letra : null, c?.capa ?? null, c?.cor ?? null, tipo, simples(`${d.titulo} ${d.artista} ${d.album} ${d.artista_album} ${d.genero}`), agora());
    indexar(id, d);
  });
  medir(id); return { id, titulo: d.titulo, artista: d.artista, capa: c?.capa ?? null };
}

/* Fila de trabalho: um arquivo por vez, para não pesar no servidor que também atende o restaurante. */
const fila = []; let ocupado = false; export const andamento = { total: 0, feitas: 0, erros: [], atual: "" };
export function enfileirar(t) { fila.push(t); andamento.total++; tocar(); }
async function tocar() {
  if (ocupado) return; ocupado = true; let novas = 0;
  while (fila.length) { const t = fila.shift(); andamento.atual = t.nome; try { const r = await importar(t.arq, t.nome, t.pasta); if (!r.repetida) novas++; t.fim?.(null, r); } catch (e) { andamento.erros.push({ nome: t.nome, erro: e.message }); t.fim?.(e); } andamento.feitas++; emitir("biblioteca", { andamento }); }
  ocupado = false; andamento.atual = ""; if (novas) { const casadas = casarTudo(); avisar("musica", novas === 1 ? "1 música nova na sua biblioteca." : `${novas} músicas novas na sua biblioteca.${casadas ? ` ${casadas} completaram suas playlists.` : ""}`, "/colecao/recentes"); }
  andamento.total = andamento.feitas = 0; setTimeout(() => { if (!ocupado) andamento.erros = []; }, 120_000); emitir("biblioteca", { andamento, fim: true });
}
export function varrerEntrada() {
  let n = 0; const anda = (dir) => { for (const x of readdirSync(dir, { withFileTypes: true })) { const a = join(dir, x.name); if (x.name.startsWith(".")) continue; if (x.isDirectory()) anda(a); else if (FORMATOS.has(extname(x.name).slice(1).toLowerCase()) && Date.now() - statSync(a).mtimeMs > 15_000 && !fila.some((f) => f.arq === a)) { enfileirar({ arq: a, nome: x.name, pasta: relative(ENTRADA, dir) }); n++; } } };
  if (!ocupado) anda(ENTRADA); return n;
}

/* Volume parecido entre as faixas: mede uma vez (EBU R128) e o tocador aplica o ganho. */
const medirFila = []; let medindo = false;
function medir(id) { medirFila.push(id); if (!medindo) { medindo = true; setTimeout(medidor, 1500); } }
async function medidor() {
  while (medirFila.length) { if (ocupado) { await new Promise((r) => setTimeout(r, 3000)); continue; } const id = medirFila.shift(), f = um("select arquivo,dur,codec from faixas where id=?", id); if (!f || f.dur > 1800) continue;
    try { const { erro } = await executar("nice", ["-n", "15", "ffmpeg", "-hide_banner", "-nostdin", "-threads", "1", "-protocol_whitelist", "file,pipe", "-i", local(join(MUSICAS, f.arquivo)), "-map", "0:a:0", "-af", "ebur128=framelog=quiet", "-f", "null", "-"]); const i = Number(/I:\s*(-?[\d.]+) LUFS/.exec(erro.slice(erro.lastIndexOf("Summary")))?.[1]); if (Number.isFinite(i) && i > -60) roda("update faixas set ganho=? where id=?", Math.max(-14, Math.min(8, -14 - i)), id); } catch { /* sem medida, toca no volume original */ }
    if (!NATIVOS.has(f.codec)) await converter(id, "alta").catch(() => {});
  } medindo = false;
}
export const NATIVOS = new Set(["mp3", "aac", "flac", "opus", "vorbis", "pcm_s16le", "pcm_s24le", "pcm_f32le"]);
export const retomarMedidas = () => { for (const f of todos("select id from faixas where ganho is null and dur<1800 and apagada is null limit 3000")) medir(f.id); };

/* Conversões guardadas em disco, com teto: a mais antiga sai primeiro. */
const KBPS = { baixa: 96, normal: 160, alta: 256 }; const fazendo = new Map(); const TETO = Number(process.env.CACHE_GB || 1) * 1e9;
export const caminho = (f) => join(MUSICAS, f.arquivo);
export function converter(id, q) {
  if (!KBPS[q]) throw new Error("qualidade desconhecida"); const alvo = join(CACHE, `${id}-${q}.m4a`);
  if (existsSync(alvo)) { utimesSync(alvo, new Date(), new Date()); return Promise.resolve(alvo); }
  const c = id + q; if (fazendo.has(c)) return fazendo.get(c);
  const f = um("select arquivo from faixas where id=?", id), t = join(TMP, `${novoId()}.m4a`);
  const p = executar("ffmpeg", [...FF, "-y", "-threads", "2", "-i", local(caminho(f)), "-map", "0:a:0", "-map_metadata", "-1", "-c:a", "aac", "-b:a", KBPS[q] + "k", "-ac", "2", "-ar", "44100", "-movflags", "+faststart", local(t)]).then(() => { renameSync(t, alvo); aparar(); return alvo; }).finally(() => { fazendo.delete(c); rmSync(t, { force: true }); });
  fazendo.set(c, p); return p;
}
function aparar() { const l = readdirSync(CACHE).map((n) => { const s = statSync(join(CACHE, n)); return { n, t: s.mtimeMs, b: s.size }; }).sort((a, b) => a.t - b.t); let s = l.reduce((x, y) => x + y.b, 0); for (const x of l) { if (s <= TETO) break; rmSync(join(CACHE, x.n), { force: true }); s -= x.b; } }
export const limparCache = () => { for (const n of readdirSync(CACHE)) rmSync(join(CACHE, n), { force: true }); };

/** Baixar em qualquer formato, já com os dados corrigidos no Toada e a capa dentro. */
export const SAIDAS = { mp3: ["libmp3lame", "-q:a", "0", "-id3v2_version", "3"], m4a: ["aac", "-b:a", "256k"], flac: ["flac"], wav: ["pcm_s16le"], ogg: ["libvorbis", "-q:a", "7"], opus: ["libopus", "-b:a", "160k"], alac: ["alac"], aiff: ["pcm_s16be", "-write_id3v2", "1"] };
export async function exportar(f, para) {
  const orig = para === "original", ext = orig ? f.formato : para === "alac" ? "m4a" : para; if (!orig && !SAIDAS[para]) throw new Error("Formato desconhecido.");
  const t = join(TMP, `${novoId()}.${ext}`), capa = f.capa && join(CAPAS, f.capa + ".jpg"), comCapa = capa && existsSync(capa) && ["mp3", "m4a", "flac", "alac"].includes(orig ? ext : para);
  const m = Object.entries({ title: f.titulo, artist: f.artista, album: f.album, album_artist: f.artista_album, date: f.ano, genre: f.genero, track: f.n, disc: f.disco, composer: f.compositor }).flatMap(([k, v]) => (v ? ["-metadata", `${k}=${v}`] : []));
  try { await executar("ffmpeg", [...FF, "-y", "-i", local(caminho(f)), ...(comCapa ? ["-i", local(capa)] : []), "-map", "0:a:0", ...(comCapa ? ["-map", "1:v:0", "-c:v", "copy", "-disposition:v:0", "attached_pic"] : []), ...m, "-c:a", ...(orig ? ["copy"] : SAIDAS[para]), local(t)]); return { arq: t, ext, temporario: true }; }
  catch (e) { rmSync(t, { force: true }); if (orig) return { arq: caminho(f), ext, temporario: false }; throw e; }
}
export function apagarDeVez(id) { const f = um("select * from faixas where id=?", id); if (!f) return; rmSync(caminho(f), { force: true }); for (const q in KBPS) rmSync(join(CACHE, `${id}-${q}.m4a`), { force: true }); junto(() => { roda("delete from curtidas where tipo='faixa' and ref=?", id); roda("delete from ouvidas where tipo='faixa' and ref=?", id); roda("delete from posicoes where tipo='faixa' and ref=?", id); roda("delete from faixas where id=?", id); }); }
