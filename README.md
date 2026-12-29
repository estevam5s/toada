<p align="center"><img src="web/public/marca/icone.svg" width="96" alt="Toada"></p>
<h1 align="center">Toada</h1>
<p align="center">A sua coleção de músicas, podcasts e audiolivros, no seu servidor.</p>

No ar em https://toada.77-216-203-35.sslip.io. Só existe a tela de entrada: não há cadastro.

## O que faz
- Recebe MP3, M4A, AAC, FLAC, WAV, OGG, Opus, AIFF, WMA, ALAC e outros; lê título, artista, álbum, capa e ano, e converte ao tocar quando o aparelho não abre o formato.
- Biblioteca, playlists (com pastas, regras automáticas e M3U), curtidas, busca, letras sincronizadas, fila, repetir, aleatório, velocidade, temporizador, volume igualado e números do que você ouviu.
- Um aparelho comanda o outro. Instala como aplicativo no computador e no celular.
- Podcasts por RSS e audiolivros, que voltam de onde pararam.
- Spotify pela porta oficial (OAuth com PKCE): traz as suas playlists e curtidas como listas, casa com os arquivos que você tem e mostra o que falta. **Não baixa áudio do Spotify.** Tocar pela conta do Spotify vem desligado e pede conta Premium.
- **Transferir para a VPS**: a playlist escolhida passa a morar aqui, com a ordem e a relação completa, para de seguir o Spotify e só toca por aquela conta se você aceitar. Para completar, aponte a pasta de músicas do computador: o Toada compara os nomes, envia só o que falta e liga cada arquivo ao item certo.
- Guardar no aparelho: playlists e álbuns tocam sem internet (`web/public/sw.js`).
- Entrar com senha, chave de acesso (digital, rosto ou YubiKey) ou código aprovado em outro aparelho (`servidor/portas.js`).
- Repetir um trecho (tecla B), desenho do som na tela cheia e cor de destaque em Ajustes.
- Abertura animada: gerada por `ferramentas/abertura-animada` do HD e escrita no `web/index.html`; o servidor libera o texto dela na CSP pelo resumo. `/?abertura` repete.

## Ligar o Spotify
1. Em https://developer.spotify.com/dashboard crie um aplicativo (Web API e Web Playback SDK).
2. Em Redirect URIs ponha o endereço que o Toada mostra em Ajustes, Spotify.
3. Cole o Client ID nessa mesma tela. Não existe segredo para colar.

## Senha
`python3 deploy/senha.py <seu e-mail>` abre uma janela do macOS. Só o resumo scrypt chega ao servidor; as sessões abertas caem.

## MCP
`POST /mcp` com `Authorization: Bearer <chave>`. As chaves saem em Ajustes, só leitura ou completas. São 21 ferramentas: buscar, tocar, montar playlist, números e outras.

## Publicar
De uma cópia fora do HD: `deploy/deploy.sh`. Compila no Mac e envia menos de 1 MB. Contêiner `toada`, rota `zz-toada.yaml`, segredos em `/opt/toada/.env`, banco e capas em `/opt/toada/dados`, músicas em `/opt/toada/musicas`. Volta: imagem `toada:anterior`. O servidor recusa envio quando sobrariam menos de 2,5 GB no disco.

## Testes
`docker build --target base -t toada-base . && docker run --rm -v "$PWD":/app -w /app toada-base sh -c 'node --test testes/*.test.mjs'`

## iPhone
`ios/enviar.sh` compila e instala com o xtool, e diz o que falta. SwiftUI, som em segundo plano, tela bloqueada e músicas baixadas. Com conta Apple gratuita, o aplicativo vale 7 dias e precisa ser instalado de novo.

## Marca
Um T que é uma colcheia. Verde #29D17F sobre #121212, letra Figtree. Arquivos em `web/public/marca`.
