#!/usr/bin/env python3
"""Define a senha do Toada. Abre uma janela do macOS; a senha não aparece na tela, no terminal nem em arquivo.
Só o resumo (scrypt) vai para o servidor."""
import hashlib, json, os, subprocess, sys, unicodedata
EMAIL = sys.argv[1] if len(sys.argv) > 1 else sys.exit("uso: python3 deploy/senha.py seu@email")
HOST = os.environ.get("VPS_HOST", "root@77.216.203.35")
def janela(texto):
    r = subprocess.run(["osascript", "-e", f'display dialog "{texto}" with title "Toada" default answer "" with hidden answer buttons {{"Cancelar","Continuar"}} default button 2', "-e", "text returned of result"], capture_output=True, text=True)
    if r.returncode: sys.exit("cancelado")
    return r.stdout.rstrip("\n")
aviso = ""
while True:
    s = janela(aviso + f"Crie a senha do Toada para {EMAIL} (10 caracteres ou mais, diferente das outras):")
    if len(s) < 10: aviso = "Ficou curta. "; continue
    if s != janela("Repita a senha:"): aviso = "As duas não eram iguais. "; continue
    break
sal = os.urandom(16)
h = hashlib.scrypt(unicodedata.normalize("NFKC", s).encode(), salt=sal, n=16384, r=8, p=1, dklen=64, maxmem=64 * 1024 * 1024)
r = subprocess.run(["ssh", "-i", os.path.expanduser("~/.ssh/nexodesk-vps"), "-o", "BatchMode=yes", HOST, "docker exec -i toada node servidor/senha.js"], input=json.dumps({"email": EMAIL, "nome": "Estevam", "senha": sal.hex() + ":" + h.hex()}), capture_output=True, text=True)
print("Senha gravada." if r.stdout.strip().endswith("ok") else "Falhou: " + r.stderr[-300:])
