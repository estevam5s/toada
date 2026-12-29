#!/bin/bash
# Espera o Xcode.xip aparecer (em Downloads ou no disco ToadaApp), monta o SDK do iPhone e instala o Toada no aparelho do cabo.
# O trabalho pesado fica num disco virtual no HD Sistemas, porque o disco do Mac tem pouco espaço.
cd "$(dirname "$0")" || exit 1; V=/Volumes/ToadaApp; I=/Volumes/Sistemas/ToadaApp.sparseimage
[ -d "$V" ] || { [ -f "$I" ] || hdiutil create -type SPARSE -fs APFS -size 90g -volname ToadaApp "$I" >/dev/null; hdiutil attach "$I" >/dev/null; } || { echo "FALHA: não montei o disco no HD"; exit 1; }
mkdir -p "$V/tmp"; echo "esperando o Xcode"
for _ in $(seq 4300); do # até 12 horas
  X=$(ls -t "$HOME"/Downloads/Xcode*.xip "$V"/Xcode*.xip 2>/dev/null | head -1)
  [ -n "$X" ] && a=$(stat -f %z "$X") && sleep 10 && [ "$a" = "$(stat -f %z "$X")" ] && [ "$a" -gt 1000000000 ] && break; X=; sleep 10
done
[ -n "$X" ] || { echo "FALHA: o arquivo não apareceu"; exit 1; }
echo "achei $X"; pkgutil --check-signature "$X" | grep -qi "Apple" || { echo "FALHA: o arquivo não tem a assinatura da Apple"; exit 1; }
case "$X" in "$V"/*) ;; *) cp "$X" "$V/" && X="$V/$(basename "$X")";; esac # o original fica em Downloads
export TMPDIR="$V/tmp/"; xtool sdk status 2>&1 | grep -qi "installed at" || xtool sdk install --slim "$X" || { echo "FALHA: SDK"; df -h "$HOME" "$V"; exit 1; }
xtool sdk status; bash enviar.sh
