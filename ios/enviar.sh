#!/bin/bash
# Compila o Toada e instala no iPhone ligado por USB, com o xtool. Diz o que falta antes de começar.
cd "$(dirname "$0")"; falta=0; diz(){ echo "FALTA: $1"; falta=1; }
command -v xtool >/dev/null || { echo "FALTA: instalar o xtool"; exit 1; }
xtool auth status 2>&1 | grep -qi "logged in" || diz "entrar na conta Apple: xtool auth login (você digita a senha)"
if ! xcodebuild -version >/dev/null 2>&1 && ! xtool sdk status 2>&1 | grep -qi "installed at"; then diz "o SDK do iPhone. Baixe o Xcode em https://developer.apple.com/download/all/ com a sua conta Apple e abra-o uma vez, ou rode: xtool sdk install <caminho do Xcode.xip>"; fi
ioreg -p IOUSB -l 2>/dev/null | grep -q '"iPhone"' || diz "ligar o iPhone no cabo USB, desbloquear e tocar em Confiar"
[ $falta = 1 ] && exit 1
echo "Tudo pronto. Compilando e instalando."; xtool dev run -c release
