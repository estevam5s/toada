// Banco em arquivo (SQLite do próprio Node). Um dono só, sem servidor de banco para cuidar.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const DADOS = process.env.DADOS || "./dados";
export const MUSICAS = process.env.MUSICAS || join(DADOS, "musicas");
export const CAPAS = join(DADOS, "capas"), CACHE = join(MUSICAS, "_cache"), TMP = join(MUSICAS, "_tmp"), ENTRADA = join(MUSICAS, "_entrada");
for (const d of [DADOS, MUSICAS, CAPAS, CACHE, TMP, ENTRADA]) mkdirSync(d, { recursive: true });

export const db = new DatabaseSync(join(DADOS, "toada.db"));
db.exec(`
pragma journal_mode=wal; pragma foreign_keys=on; pragma busy_timeout=4000; pragma synchronous=normal;
create table if not exists dono(id integer primary key check(id=1), email text not null, nome text not null, senha text not null);
create table if not exists sessoes(hash text primary key, nome text not null default '', app integer not null default 0, criada integer not null, vista integer not null, ate integer not null);
create table if not exists tentativas(chave text not null, em integer not null);
create index if not exists tentativas_i on tentativas(chave, em);
create table if not exists chaves(id text primary key, nome text not null, hash text not null unique, completa integer not null default 0, criada integer not null, usada integer);
create table if not exists config(chave text primary key, valor text not null);
create table if not exists faixas(
  id text primary key, arquivo text not null unique, hash text not null unique, tamanho integer not null, formato text not null, codec text not null, bitrate integer, hz integer, bits integer, canais integer, dur real not null default 0,
  titulo text not null, artista text not null, album text not null default '', artista_album text not null default '', album_id text, ano integer, genero text not null default '', n integer, disco integer, compositor text not null default '', isrc text, bpm integer,
  letra text, letra_sinc text, capa text, cor text, ganho real, tipo text not null default 'musica', busca text not null default '', criada integer not null, apagada integer);
create index if not exists faixas_album on faixas(album_id); create index if not exists faixas_isrc on faixas(isrc);
create table if not exists faixa_artistas(faixa_id text not null references faixas(id) on delete cascade, chave text not null, nome text not null, pos integer not null, primary key(faixa_id, chave));
create index if not exists faixa_artistas_i on faixa_artistas(chave);
create table if not exists artistas(chave text primary key, nome text not null, capa text, bio text not null default '', seguindo integer not null default 0);
create table if not exists pastas(id text primary key, nome text not null, criada integer not null);
create table if not exists playlists(id text primary key, nome text not null, descricao text not null default '', capa text, regras text, pasta_id text references pastas(id) on delete set null, spotify_id text unique, spotify_dono text, spotify_versao text, imagem text, total_fora integer, criada integer not null, mudada integer not null);
create table if not exists itens(id text primary key, playlist_id text not null references playlists(id) on delete cascade, pos real not null, faixa_id text references faixas(id) on delete set null, spotify_uri text, titulo text not null default '', artista text not null default '', album text not null default '', dur real, isrc text, imagem text, em integer not null);
create index if not exists itens_i on itens(playlist_id, pos); create index if not exists itens_f on itens(faixa_id);
create table if not exists curtidas(tipo text not null, ref text not null, em integer not null, primary key(tipo, ref));
create table if not exists fixados(tipo text not null, ref text not null, em integer not null, primary key(tipo, ref));
create table if not exists ouvidas(id integer primary key, tipo text not null default 'faixa', ref text not null, em integer not null, seg integer not null, aparelho text not null default '', contexto text not null default '');
create index if not exists ouvidas_i on ouvidas(em); create index if not exists ouvidas_r on ouvidas(ref);
create table if not exists posicoes(tipo text not null, ref text not null, seg real not null, fim integer not null default 0, em integer not null, primary key(tipo, ref));
create table if not exists podcasts(id text primary key, url text not null unique, titulo text not null, autor text not null default '', descricao text not null default '', imagem text, lido integer not null, criada integer not null);
create table if not exists episodios(id text primary key, podcast_id text not null references podcasts(id) on delete cascade, guid text not null, titulo text not null, descricao text not null default '', audio text not null, dur real, publicado integer, unique(podcast_id, guid));
create index if not exists episodios_i on episodios(podcast_id, publicado);
create table if not exists avisos(id integer primary key, tipo text not null, texto text not null, link text not null default '', em integer not null, lido integer not null default 0);
`);
for (const c of ["origem text", "transferida integer"]) try { db.exec("alter table playlists add column " + c); } catch {} // listas que vieram do Spotify e agora moram aqui
const pronto = new Map();
const p = (s) => { let x = pronto.get(s); if (!x) pronto.set(s, (x = db.prepare(s))); return x; };
export const todos = (s, ...a) => p(s).all(...a);
export const um = (s, ...a) => p(s).get(...a);
export const roda = (s, ...a) => p(s).run(...a);
let dentro = 0;
export function junto(f) { if (dentro) return f(); db.exec("begin immediate"); dentro = 1; try { const r = f(); db.exec("commit"); return r; } catch (e) { db.exec("rollback"); throw e; } finally { dentro = 0; } }
export const agora = () => Date.now();
export const ler = (c, padrao = null) => { const r = um("select valor from config where chave=?", c); return r ? JSON.parse(r.valor) : padrao; };
export const gravar = (c, v) => (v == null ? roda("delete from config where chave=?", c) : roda("insert into config values(?,?) on conflict(chave) do update set valor=excluded.valor", c, JSON.stringify(v)));
export const avisar = (tipo, texto, link = "") => roda("insert into avisos(tipo,texto,link,em) values(?,?,?,?)", tipo, texto, link, agora());
export const simples = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
