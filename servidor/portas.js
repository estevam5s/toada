// Outras formas de entrar: chave de acesso (digital, rosto ou YubiKey) e código aprovado em um aparelho que já entrou.
import { createHash, createPublicKey, randomBytes, randomInt, timingSafeEqual, verify } from "node:crypto";
import { agora, db, roda, todos, um } from "./banco.js";
import { Aviso } from "./consultas.js";
db.exec("create table if not exists acessos(id text primary key, chave text not null, conta integer not null default 0, nome text not null, criada integer not null, usada integer)");
const desafios = new Map(), limpar = (m) => { for (const [k, v] of m) if (v.ate < agora()) m.delete(k); };
const sha = (b) => createHash("sha256").update(b).digest(), b64 = (s, max = 4000) => { if (typeof s !== "string" || !s || s.length > max || !/^[\w-]+$/.test(s)) throw new Aviso("Resposta inválida da chave de acesso."); return Buffer.from(s, "base64url"); };
export function portas(url) {
  const { origin, hostname } = new URL(url);
  const desafio = (uso) => { limpar(desafios); if (desafios.size > 500) throw new Aviso("Tente de novo em alguns minutos.", 429); const d = randomBytes(32).toString("base64url"); desafios.set(d, { uso, ate: agora() + 3e5 }); return d; };
  const conferir = (cliente, dados, uso) => { let c; try { c = JSON.parse(cliente); } catch { throw new Aviso("Resposta inválida da chave de acesso."); } const d = desafios.get(c.challenge); desafios.delete(c.challenge); if (!d || d.uso !== uso || d.ate < agora() || c.type !== (uso === "criar" ? "webauthn.create" : "webauthn.get") || c.origin !== origin || c.crossOrigin === true) throw new Aviso("O pedido venceu. Tente de novo.", 401); if (dados.length < 37 || !timingSafeEqual(dados.subarray(0, 32), sha(hostname)) || (dados[32] & 5) !== 5) throw new Aviso("A chave precisa confirmar que é você, com a digital, o rosto ou o PIN.", 401); return dados.readUInt32BE(33); };
  return {
    lista: () => todos("select id,nome,criada,usada from acessos order by criada"), apagar: (id) => (roda("delete from acessos where id=?", id), { ok: true }),
    pedirNova: (dono) => ({ desafio: desafio("criar"), site: hostname, usuario: sha("toada:" + dono.email).toString("base64url"), email: dono.email, nome: dono.nome, ja: todos("select id from acessos").map((x) => x.id) }),
    guardar(d) { const dados = b64(d.dados), conta = conferir(b64(d.cliente).toString(), dados, "criar"), id = b64(d.id, 1400).toString("base64url"), chave = b64(d.chave); if (!(dados[32] & 64) || dados.length < 55 || dados.subarray(55, 55 + dados.readUInt16BE(53)).toString("base64url") !== id) throw new Aviso("Resposta inválida da chave de acesso."); let k; try { k = createPublicKey({ key: chave, format: "der", type: "spki" }); } catch { throw new Aviso("Este tipo de chave não é aceito."); } if (!["ec", "rsa"].includes(k.asymmetricKeyType)) throw new Aviso("Este tipo de chave não é aceito."); if (um("select count(*) q from acessos").q >= 10) throw new Aviso("Dá para guardar até 10 chaves."); roda("insert into acessos(id,chave,conta,nome,criada) values(?,?,?,?,?) on conflict(id) do nothing", id, chave.toString("base64"), conta, String(d.nome || "Chave de acesso").trim().slice(0, 60), agora()); return this.lista(); },
    pedirEntrada: () => ({ desafio: desafio("entrar"), site: hostname, tem: um("select count(*) q from acessos").q > 0 }),
    entrar(d) { const x = um("select * from acessos where id=?", String(d.id || "").slice(0, 1400)), cliente = b64(d.cliente), dados = b64(d.dados); if (!x) throw new Aviso("Esta chave não está cadastrada no Toada.", 401); const conta = conferir(cliente.toString(), dados, "entrar"); let ok = false; try { ok = verify("sha256", Buffer.concat([dados, sha(cliente)]), createPublicKey({ key: Buffer.from(x.chave, "base64"), format: "der", type: "spki" }), b64(d.assinatura)); } catch {} if (!ok || (x.conta && conta <= x.conta)) throw new Aviso("A chave não confere.", 401); roda("update acessos set conta=?,usada=? where id=?", conta, agora(), x.id); },
  };
}

/* ── código: o aparelho novo mostra, o que já entrou aprova ── */
const pedidos = new Map(), LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function novoCodigo(aparelho) { limpar(pedidos); if (pedidos.size > 200) throw new Aviso("Tente de novo em alguns minutos.", 429); const codigo = Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join(""), segredo = randomBytes(32).toString("base64url"); pedidos.set(segredo, { codigo, aparelho: String(aparelho || "Aparelho novo").slice(0, 60), ate: agora() + 3e5, ok: false }); return { codigo, segredo }; }
export function verCodigo(segredo) { const p = pedidos.get(String(segredo)); if (!p || p.ate < agora()) throw new Aviso("O código venceu. Peça outro.", 410); if (!p.ok) return null; pedidos.delete(String(segredo)); return p; }
const achar = (c) => { limpar(pedidos); const k = String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); const p = [...pedidos.values()].find((x) => x.codigo === k && !x.ok); if (!p) throw new Aviso("Código errado ou vencido.", 404); return p; };
export const olharCodigo = (c) => ({ aparelho: achar(c).aparelho }); export const aprovarCodigo = (c) => { const p = achar(c); p.ok = true; return { aparelho: p.aparelho }; };
