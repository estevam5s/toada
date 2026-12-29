// Troca o resumo da senha do dono. Recebe {"email","nome","senha":"sal:resumo"} pela entrada; nunca a senha em si.
import { roda } from "./banco.js"; let t = ""; for await (const d of process.stdin) t += d; const { email, nome, senha } = JSON.parse(t); if (!/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(senha) || !/@/.test(email)) throw new Error("dados inválidos");
roda("insert into dono values(1,?,?,?) on conflict(id) do update set email=excluded.email,senha=excluded.senha", email.toLowerCase(), nome || "Estevam", senha); roda("delete from sessoes"); roda("delete from tentativas"); console.log("ok");
